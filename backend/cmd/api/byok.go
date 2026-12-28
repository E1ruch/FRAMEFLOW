package main

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"syscall"
	"time"

	"frameflow/internal/happywan"
	"frameflow/internal/studio"
	"github.com/jackc/pgx/v5"
)

type keyRepo interface {
	ProviderKey(context.Context, string) (studio.ProviderKey, error)
	SaveProviderKey(context.Context, studio.ProviderKey) error
	DeleteProviderKey(context.Context, string) error
	ProviderKeyAccounts(context.Context) ([]string, error)
}
type keyVault struct{ aead cipher.AEAD }

func newKeyVault(master string) (*keyVault, error) {
	raw, e := base64.StdEncoding.DecodeString(strings.TrimSpace(master))
	if e != nil {
		raw, e = base64.RawStdEncoding.DecodeString(strings.TrimSpace(master))
	}
	if e != nil || len(raw) != 32 {
		return nil, errors.New("invalid master key configuration")
	}
	block, e := aes.NewCipher(raw)
	clear(raw)
	if e != nil {
		return nil, e
	}
	aead, e := cipher.NewGCM(block)
	if e != nil {
		return nil, e
	}
	return &keyVault{aead}, nil
}
func keyAAD(id, version string) []byte {
	return []byte("frameflow:openrouter:key:v1:" + id + ":" + version)
}
func (v *keyVault) seal(id, version, key string) ([]byte, error) {
	nonce := make([]byte, v.aead.NonceSize())
	if _, e := rand.Read(nonce); e != nil {
		return nil, e
	}
	return v.aead.Seal(nonce, nonce, []byte(key), keyAAD(id, version)), nil
}
func (v *keyVault) open(k studio.ProviderKey) (string, error) {
	n := v.aead.NonceSize()
	if len(k.Ciphertext) < n+v.aead.Overhead() {
		return "", errors.New("invalid ciphertext")
	}
	plain, e := v.aead.Open(nil, k.Ciphertext[:n], k.Ciphertext[n:], keyAAD(k.AccountID, k.Version))
	if e != nil {
		return "", errors.New("key vault unavailable")
	}
	key := string(plain)
	clear(plain)
	return key, nil
}

type byokManager struct {
	studio    *studio.Store
	accounts  *accountsAPI
	repo      keyRepo
	vault     *keyVault
	dir       string
	limit     int64
	unlimited bool
	newClient func(string, string) (*happywan.Client, error)
	wake      chan string
}

var accountPath = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,128}$`)

func newBYOK(a *accountsAPI, repo keyRepo, dir string, vault *keyVault, limit int64) *byokManager {
	return &byokManager{accounts: a, repo: repo, dir: dir, vault: vault, limit: limit, wake: make(chan string, 32), newClient: func(key, version string) (*happywan.Client, error) {
		return happywan.NewAccountOpenRouter(key, version, nil)
	}}
}
func configuredBYOK(a *accountsAPI, db *studio.Store) *byokManager {
	var vault *keyVault
	raw := os.Getenv("FRAMEFLOW_BYOK_DAILY_LIMIT_MICROUSD")
	unlimited := raw == "unlimited"
	limit, err := strconv.ParseInt(raw, 10, 64)
	if err != nil {
		limit = 0
	}
	if os.Getenv("FRAMEFLOW_BYOK_ENABLE") == "1" && !a.legacy && (unlimited || limit > 0) {
		vault, _ = newKeyVault(os.Getenv("FRAMEFLOW_BYOK_MASTER_KEY"))
	}
	m := newBYOK(a, db, filepath.Join(os.Getenv("DATA_DIR"), "byok"), vault, limit)
	m.unlimited = unlimited
	m.studio = db
	a.videoStages = m.videoStages
	return m
}
func (m *byokManager) enabled() bool {
	return m.vault != nil && (m.unlimited || m.limit > 0) && !m.accounts.legacy
}
func (m *byokManager) flow(id string) *happywan.Workflow {
	flow := &happywan.Workflow{Dir: filepath.Join(m.dir, id), DailyLimitMicroUSD: m.limit, UnlimitedDailyBudget: m.unlimited}
	if m.studio != nil {
		flow.BindShot = func(ctx context.Context, shot, job string, r happywan.Request, save func() error) error {
			return m.studio.QueueVideo(ctx, id, shot, job, r.Model, r.Input.Prompt, r.Parameters.Ratio, save)
		}
		flow.OnTerminal = func(j happywan.Job) {
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			// A missed write is reconciled on the next studio read.
			_ = m.studio.FinishVideo(ctx, id, j.ShotID, j.ID, j.Status == "succeeded")
		}
	}
	return flow
}
func (m *byokManager) client(ctx context.Context, id string) (*happywan.Client, error) {
	if !m.enabled() {
		return nil, errors.New("key vault disabled")
	}
	k, e := m.repo.ProviderKey(ctx, id)
	if e != nil {
		return nil, e
	}
	if k.AccountID != id {
		return nil, errors.New("invalid key scope")
	}
	key, e := m.vault.open(k)
	if e != nil {
		return nil, e
	}
	return m.newClient(key, k.Version)
}

// A separate advisory file lock serializes key rotation, deletion, submits
// and worker polling, including across local processes sharing this journal.
func (m *byokManager) lock(id string) (func(), error) {
	if !accountPath.MatchString(id) {
		return nil, errors.New("invalid account")
	}
	dir := m.flow(id).Dir
	if e := os.MkdirAll(dir, 0700); e != nil {
		return nil, e
	}
	info, e := os.Lstat(dir)
	if e != nil || !info.IsDir() || info.Mode().Perm()&0077 != 0 {
		return nil, errors.New("private account journal required")
	}
	f, e := os.OpenFile(filepath.Join(dir, ".key-lock"), os.O_CREATE|os.O_RDWR, 0600)
	if e != nil {
		return nil, e
	}
	if e = syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); e != nil {
		f.Close()
		return nil, errors.New("account generation in progress")
	}
	return func() { _ = syscall.Flock(int(f.Fd()), syscall.LOCK_UN); _ = f.Close() }, nil
}
func (m *byokManager) canChange(id string) (bool, error) {
	jobs, e := m.flow(id).List()
	if e != nil {
		return false, e
	}
	for _, j := range jobs {
		if !j.Terminal() || (j.Provider == "openrouter" && j.Status == "succeeded" && j.ActualCost == nil) {
			return false, nil
		}
	}
	return true, nil
}

type keyStatus struct {
	Configured bool              `json:"configured"`
	Available  bool              `json:"available"`
	Key        *happywan.KeyInfo `json:"key,omitempty"`
	Reason     string            `json:"reason,omitempty"`
}

func (m *byokManager) status(ctx context.Context, id string) (keyStatus, error) {
	k, e := m.repo.ProviderKey(ctx, id)
	if errors.Is(e, pgx.ErrNoRows) {
		return keyStatus{Available: m.enabled()}, nil
	}
	if e != nil {
		return keyStatus{}, e
	}
	result := keyStatus{Configured: true, Available: m.enabled()}
	if !m.enabled() {
		result.Reason = "Подключение ключей пока отключено"
		return result, nil
	}
	if k.AccountID != id {
		return keyStatus{}, errors.New("key scope mismatch")
	}
	key, e := m.vault.open(k)
	if e != nil {
		result.Available = false
		result.Reason = "Хранилище ключей недоступно"
		return result, nil
	}
	c, e := m.newClient(key, k.Version)
	if e != nil {
		result.Available = false
		result.Reason = "Ключ недоступен"
		return result, nil
	}
	info, e := c.KeyInfo(ctx)
	if e != nil {
		result.Reason = "Не удалось проверить ключ"
		if errors.Is(e, happywan.ErrInvalidAPIKey) {
			result.Reason = "Ключ больше не действителен"
		}
		return result, nil
	}
	result.Key = &info
	return result, nil
}
func validAPIKey(key string) bool {
	if len(key) < 16 || len(key) > 512 {
		return false
	}
	for _, c := range key {
		if c < 33 || c > 126 {
			return false
		}
	}
	return true
}
func (m *byokManager) settings(out http.ResponseWriter, r *http.Request) {
	out.Header().Set("Cache-Control", "private, no-store")
	out.Header().Set("X-Content-Type-Options", "nosniff")
	if !m.accounts.valid(r, false) {
		accountError(out, 403, "Недопустимый источник запроса")
		return
	}
	user, _, ok := m.accounts.require(out, r)
	if !ok {
		return
	}
	if !accountPath.MatchString(user.ID) {
		accountError(out, 403, "Недопустимый аккаунт")
		return
	}
	if r.Method == "GET" {
		if r.URL.Query().Get("balance") == "1" {
			var balance *float64
			if m.enabled() {
				if client, err := m.client(r.Context(), user.ID); err == nil {
					balance = client.Balance(r.Context())
				}
			}
			accountJSON(out, 200, map[string]*float64{"balance_usd": balance})
			return
		}
		st, e := m.status(r.Context(), user.ID)
		if e != nil {
			accountError(out, 503, "Настройки недоступны")
			return
		}
		if !m.enabled() && st.Reason == "" {
			st.Reason = "Подключение ключей пока отключено"
		}
		accountJSON(out, 200, st)
		return
	}
	if r.Method != "POST" && r.Method != "DELETE" {
		accountError(out, 405, "Метод недоступен")
		return
	}
	if !m.enabled() {
		accountError(out, 503, "Подключение ключей пока отключено")
		return
	}
	unlock, e := m.lock(user.ID)
	if e != nil {
		accountError(out, 409, "Дождитесь завершения операции")
		return
	}
	defer unlock()
	allowed, e := m.canChange(user.ID)
	if e != nil {
		accountError(out, 503, "Не удалось проверить задачи")
		return
	}
	if !allowed {
		accountError(out, 409, "Ключ нельзя менять до завершения или сверки задач")
		return
	}
	if r.Method == "DELETE" {
		if e = m.repo.DeleteProviderKey(r.Context(), user.ID); e != nil {
			accountError(out, 503, "Не удалось удалить ключ")
			return
		}
		accountJSON(out, 200, keyStatus{Available: true})
		return
	}
	var body struct {
		Key string `json:"api_key"`
	}
	if !accountDecode(out, r, &body) || !validAPIKey(body.Key) {
		accountError(out, 400, "Введите корректный ключ OpenRouter")
		return
	}
	version := rand.Text()
	c, e := m.newClient(body.Key, version)
	if e != nil {
		accountError(out, 400, "Некорректный ключ")
		return
	}
	info, e := c.KeyInfo(r.Context())
	if errors.Is(e, happywan.ErrInvalidAPIKey) {
		accountError(out, 400, "OpenRouter отклонил ключ")
		return
	}
	if e != nil {
		accountError(out, 503, "Не удалось проверить ключ в OpenRouter")
		return
	}
	ciphertext, e := m.vault.seal(user.ID, version, body.Key)
	if e != nil {
		accountError(out, 503, "Хранилище ключей недоступно")
		return
	}
	if e = m.repo.SaveProviderKey(r.Context(), studio.ProviderKey{AccountID: user.ID, Version: version, Ciphertext: ciphertext}); e != nil {
		accountError(out, 503, "Не удалось сохранить ключ")
		return
	}
	accountJSON(out, 200, keyStatus{Configured: true, Available: true, Key: &info})
}
func (m *byokManager) video(out http.ResponseWriter, r *http.Request) {
	out.Header().Set("Cache-Control", "private, no-store")
	out.Header().Set("X-Content-Type-Options", "nosniff")
	if !m.accounts.valid(r, false) {
		accountError(out, 403, "Недопустимый источник запроса")
		return
	}
	user, _, ok := m.accounts.require(out, r)
	if !ok {
		return
	}
	if !accountPath.MatchString(user.ID) {
		accountError(out, 403, "Недопустимый аккаунт")
		return
	}
	// A paid submit is serialized with key mutations and worker operations.
	if r.Method == "POST" && r.URL.Path == "/api/video/jobs" {
		unlock, e := m.lock(user.ID)
		if e != nil {
			accountError(out, 409, "Дождитесь завершения операции")
			return
		}
		defer unlock()
	}
	flow := m.flow(user.ID)
	if m.enabled() {
		client, e := m.client(r.Context(), user.ID)
		if e == nil {
			flow.Client = client
		} else if !errors.Is(e, pgx.ErrNoRows) && r.Method == "POST" {
			accountError(out, 503, "Ключ недоступен")
			return
		}
	}
	// No owner/shared provider key can substitute for the account's own key.
	// Verify the exact account session again at the generation boundary.
	handler, e := happywan.NewAccountVideo(flow, func(q *http.Request) bool {
		if !m.accounts.valid(q, false) {
			return false
		}
		actual, _, e := m.accounts.identity(q)
		return e == nil && actual.ID == user.ID
	})
	if e != nil {
		accountError(out, 503, "Видео недоступно")
		return
	}
	handler.ServeHTTP(out, r)
	if r.Method == "POST" && strings.HasSuffix(r.URL.Path, "/poll") {
		select {
		case m.wake <- user.ID:
		default:
		}
	}
}
func (m *byokManager) poll(ctx context.Context, id string, manual bool) {
	if !accountPath.MatchString(id) {
		return
	}
	unlock, e := m.lock(id)
	if e != nil {
		return
	}
	defer unlock()
	flow := m.flow(id)
	jobs, e := flow.List()
	if e != nil {
		return
	}
	active := false
	for _, j := range jobs {
		if (!j.Terminal() && j.TaskID != "") || (j.Speech && j.Status == "succeeded" && j.GenerationID != "" && j.ActualCost == nil) {
			active = true
			break
		}
	}
	if !active {
		return
	}
	client, e := m.client(ctx, id)
	if e != nil {
		return
	}
	flow.Client = client
	for _, j := range jobs {
		if j.Speech {
			flow.ReconcileSpeech(ctx, j)
		}
	}
	handler, e := happywan.NewAccountVideo(flow, func(*http.Request) bool { return false })
	if e == nil {
		handler.PollKnown(ctx, manual)
	}
}
func (m *byokManager) scan(ctx context.Context) {
	ids, e := m.repo.ProviderKeyAccounts(ctx)
	if e != nil {
		return
	}
	for _, id := range ids {
		if ctx.Err() != nil {
			return
		}
		m.poll(ctx, id, false)
	}
}
func (m *byokManager) Run(ctx context.Context) {
	if !m.enabled() {
		return
	}
	m.scan(ctx)
	ticker := time.NewTicker(happywan.PollInterval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case id := <-m.wake:
			m.poll(ctx, id, true)
		case <-ticker.C:
			m.scan(ctx)
		}
	}
}

// Only pending account jobs need a journal lookup. A crash between saving the
// MP4 receipt and committing the take is repaired without another paid call.
func (m *byokManager) videoStages(ctx context.Context, id string, s *studio.State) bool {
	flow := m.flow(id)
	changed := false
	for _, project := range s.Projects {
		for _, episode := range project.Episodes {
			for _, shot := range episode.Shots {
				for i := range shot.Takes {
					t := &shot.Takes[i]
					if t.VideoStatus == "" || t.Due == 0 {
						continue
					}
					j, err := flow.Inspect(t.ID)
					if err != nil || j.ShotID != shot.ID {
						t.VideoStatus = "unknown"
						continue
					}
					if !j.Terminal() {
						t.VideoStatus = j.Status
						continue
					}
					if m.studio.FinishVideo(ctx, id, shot.ID, j.ID, j.Status == "succeeded") == nil {
						changed = true
					} else {
						t.VideoStatus = "download_pending"
					}
				}
			}
		}
	}
	return changed
}
