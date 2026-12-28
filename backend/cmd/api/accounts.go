package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"net/mail"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"frameflow/internal/happywan"
	"frameflow/internal/studio"
	"github.com/jackc/pgx/v5"
	"github.com/redis/go-redis/v9"
	"golang.org/x/crypto/argon2"
	"golang.org/x/text/unicode/norm"
)

const accountCookie = "ff_account"
const accountTTL = 24 * time.Hour

type accountRepo interface {
	CreateAccount(context.Context, string, string, string, string) (studio.Account, error)
	AccountByEmail(context.Context, string) (studio.Account, error)
	AccountByID(context.Context, string) (studio.Account, error)
	Do(string, string, *studio.Command) (*studio.State, string, error)
}
type accountSessions interface {
	Get(context.Context, string) (string, error)
	Rotate(context.Context, string, string, string) error
	Delete(context.Context, string) error
}
type redisAccountSessions struct {
	r      *redis.Client
	prefix string
}

func (s redisAccountSessions) key(token string) string {
	h := sha256.Sum256([]byte(token))
	return s.prefix + hex.EncodeToString(h[:])
}
func (s redisAccountSessions) Get(ctx context.Context, token string) (string, error) {
	return s.r.Get(ctx, s.key(token)).Result()
}
func (s redisAccountSessions) Rotate(ctx context.Context, old, next, id string) error {
	_, e := s.r.TxPipelined(ctx, func(p redis.Pipeliner) error {
		if old != "" {
			p.Del(ctx, s.key(old))
		}
		p.Set(ctx, s.key(next), id, accountTTL)
		return nil
	})
	return e
}
func (s redisAccountSessions) Delete(ctx context.Context, token string) error {
	return s.r.Del(ctx, s.key(token)).Err()
}

type accountsAPI struct {
	videoStages    func(context.Context, string, *studio.State) bool
	repo           accountRepo
	sessions       accountSessions
	hosts, origins map[string]bool
	legacy         bool
	mu             sync.Mutex
	windows        map[string]attemptWindow
	hashes         chan struct{}
	dummy          string
}
type attemptWindow struct {
	count int
	until time.Time
}

func newAccounts(repo accountRepo, sessions accountSessions, webPort, apiPort int, legacy bool) *accountsAPI {
	a := &accountsAPI{repo: repo, sessions: sessions, legacy: legacy, hosts: map[string]bool{}, origins: map[string]bool{}, windows: map[string]attemptWindow{}, hashes: make(chan struct{}, 2)}
	for _, host := range []string{"127.0.0.1", "localhost"} {
		web := fmt.Sprintf("%s:%d", host, webPort)
		api := fmt.Sprintf("%s:%d", host, apiPort)
		a.hosts[web] = true
		a.hosts[api] = true
		a.origins["http://"+web] = true
	}
	a.dummy, _ = passwordHash("not-an-account-password")
	return a
}
func (a *accountsAPI) valid(r *http.Request, owner bool) bool {
	if !a.hosts[strings.ToLower(r.Host)] {
		return false
	}
	if f := r.Header.Get("X-Forwarded-Host"); f != "" && !a.hosts[strings.ToLower(f)] {
		return false
	}
	if p := r.Header.Get("X-Forwarded-Proto"); p != "" && p != "http" {
		return false
	}
	switch r.Header.Get("Sec-Fetch-Site") {
	case "", "same-origin", "none":
	default:
		return false
	}
	if r.Method == "GET" || r.Method == "HEAD" {
		return true
	}
	if (r.Method != "POST" && r.Method != "DELETE") || !a.origins[r.Header.Get("Origin")] {
		return false
	}
	if owner {
		return r.Header.Get("X-Frameflow-HappyWan") == "1"
	}
	typ, _, e := mime.ParseMediaType(r.Header.Get("Content-Type"))
	return e == nil && typ == "application/json" && r.Header.Get("X-Frameflow") == "account"
}
func (a *accountsAPI) rate(action string, limit int) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	now := time.Now()
	win := a.windows[action]
	if now.After(win.until) {
		win = attemptWindow{until: now.Add(time.Minute)}
	}
	if win.count >= limit {
		return false
	}
	win.count++
	a.windows[action] = win
	return true
}
func normalizeUsername(v string) (string, string, bool) {
	display := norm.NFKC.String(strings.TrimSpace(v))
	n := utf8.RuneCountInString(display)
	if n < 3 || n > 40 {
		return "", "", false
	}
	for _, r := range display {
		if !unicode.IsLetter(r) && !unicode.IsDigit(r) && r != '_' && r != '-' {
			return "", "", false
		}
	}
	return display, strings.ToLower(display), true
}
func normalizeEmail(v string) (string, bool) {
	v = strings.ToLower(strings.TrimSpace(v))
	if len(v) < 3 || len(v) > 254 {
		return "", false
	}
	for _, c := range v {
		if c < 33 || c > 126 {
			return "", false
		}
	}
	x, e := mail.ParseAddress(v)
	return v, e == nil && x.Address == v && strings.Contains(v, "@")
}
func validPassword(v string) bool {
	return len(v) <= 512 && utf8.RuneCountInString(v) >= 12 && utf8.RuneCountInString(v) <= 128
}
func passwordHash(password string) (string, error) {
	salt := make([]byte, 16)
	if _, e := rand.Read(salt); e != nil {
		return "", e
	}
	hash := argon2.IDKey([]byte(password), salt, 3, 64*1024, 2, 32)
	b := base64.RawStdEncoding
	return "$argon2id$v=19$m=65536,t=3,p=2$" + b.EncodeToString(salt) + "$" + b.EncodeToString(hash), nil
}
func verifyPassword(hash, password string) bool {
	parts := strings.Split(hash, "$")
	if len(parts) != 6 || parts[1] != "argon2id" || parts[2] != "v=19" || parts[3] != "m=65536,t=3,p=2" {
		return false
	}
	b := base64.RawStdEncoding
	salt, e := b.DecodeString(parts[4])
	expected, e2 := b.DecodeString(parts[5])
	if e != nil || e2 != nil || len(salt) != 16 || len(expected) != 32 {
		return false
	}
	actual := argon2.IDKey([]byte(password), salt, 3, 64*1024, 2, 32)
	return subtle.ConstantTimeCompare(actual, expected) == 1
}
func accountJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}
func accountError(w http.ResponseWriter, code int, msg string) {
	accountJSON(w, code, map[string]string{"error": msg})
}
func accountDecode(w http.ResponseWriter, r *http.Request, v any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	d := json.NewDecoder(r.Body)
	d.DisallowUnknownFields()
	if d.Decode(v) != nil {
		return false
	}
	var extra any
	return d.Decode(&extra) == io.EOF
}
func accountToken(r *http.Request) string {
	if c, e := r.Cookie(accountCookie); e == nil && len(c.Value) <= 128 {
		return c.Value
	}
	return ""
}
func (a *accountsAPI) identity(r *http.Request) (studio.Account, string, error) {
	token := accountToken(r)
	if token == "" {
		return studio.Account{}, "", redis.Nil
	}
	id, e := a.sessions.Get(r.Context(), token)
	if e != nil {
		return studio.Account{}, "", e
	}
	user, e := a.repo.AccountByID(r.Context(), id)
	return user, token, e
}
func clearOwnerCookie(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{Name: "ff_happywan_owner", Path: "/api/happywan", HttpOnly: true, SameSite: http.SameSiteStrictMode, MaxAge: -1})
}
func (a *accountsAPI) establish(w http.ResponseWriter, r *http.Request, user studio.Account) {
	token := rand.Text()
	if e := a.sessions.Rotate(r.Context(), accountToken(r), token, user.ID); e != nil {
		accountError(w, 503, "Не удалось создать сессию")
		return
	}
	clearOwnerCookie(w)
	http.SetCookie(w, &http.Cookie{Name: accountCookie, Value: token, Path: "/api", HttpOnly: true, SameSite: http.SameSiteStrictMode, MaxAge: int(accountTTL.Seconds())})
	accountJSON(w, 200, map[string]any{"authenticated": true, "mode": "account", "user": user})
}
func (a *accountsAPI) auth(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	if !a.valid(r, false) {
		accountError(w, 403, "Недопустимый источник запроса")
		return
	}
	path := strings.TrimPrefix(r.URL.Path, "/api/auth")
	if path == "/session" && r.Method == "GET" {
		if a.legacy {
			accountJSON(w, 200, map[string]any{"authenticated": true, "mode": "legacy"})
			return
		}
		user, _, e := a.identity(r)
		if e == nil {
			accountJSON(w, 200, map[string]any{"authenticated": true, "mode": "account", "user": user})
			return
		}
		if errors.Is(e, redis.Nil) || errors.Is(e, pgx.ErrNoRows) {
			accountJSON(w, 200, map[string]any{"authenticated": false, "mode": "account"})
			return
		}
		accountError(w, 503, "Сессия недоступна")
		return
	}
	if a.legacy || r.Method != "POST" {
		accountError(w, 404, "Ресурс не найден")
		return
	}
	if path == "/logout" {
		var empty struct{}
		if !accountDecode(w, r, &empty) {
			accountError(w, 400, "Некорректный запрос")
			return
		}
		if token := accountToken(r); token != "" {
			if e := a.sessions.Delete(r.Context(), token); e != nil {
				accountError(w, 503, "Не удалось завершить сессию")
				return
			}
		}
		clearOwnerCookie(w)
		http.SetCookie(w, &http.Cookie{Name: accountCookie, Path: "/api", HttpOnly: true, SameSite: http.SameSiteStrictMode, MaxAge: -1})
		accountJSON(w, 200, map[string]any{"authenticated": false, "mode": "account"})
		return
	}
	if path != "/register" && path != "/login" {
		accountError(w, 404, "Ресурс не найден")
		return
	}
	var input struct {
		Username string `json:"username"`
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if !accountDecode(w, r, &input) {
		accountError(w, 400, "Некорректный запрос")
		return
	}
	email, ok := normalizeEmail(input.Email)
	limit := 20
	if path == "/register" {
		limit = 5
	}
	if !a.rate(path, limit) {
		accountError(w, 429, "Слишком много попыток. Попробуйте через минуту.")
		return
	}
	if !ok || !validPassword(input.Password) {
		accountError(w, 400, "Проверьте email и пароль (12–128 символов)")
		return
	}
	select {
	case a.hashes <- struct{}{}:
		defer func() { <-a.hashes }()
	default:
		accountError(w, 429, "Попробуйте через несколько секунд")
		return
	}
	if path == "/register" {
		name, key, ok := normalizeUsername(input.Username)
		if !ok {
			accountError(w, 400, "Имя: 3–40 букв, цифр, дефисов или подчёркиваний")
			return
		}
		hash, e := passwordHash(input.Password)
		if e != nil {
			accountError(w, 503, "Не удалось создать аккаунт")
			return
		}
		user, e := a.repo.CreateAccount(r.Context(), name, key, email, hash)
		if errors.Is(e, studio.ErrDuplicateAccount) {
			accountError(w, 409, "Имя или email уже заняты")
			return
		}
		if e != nil {
			accountError(w, 503, "Не удалось создать аккаунт")
			return
		}
		a.establish(w, r, user)
		return
	}
	user, e := a.repo.AccountByEmail(r.Context(), email)
	hash := a.dummy
	if e == nil {
		hash = user.PasswordHash
	}
	valid := verifyPassword(hash, input.Password)
	if e != nil && !errors.Is(e, pgx.ErrNoRows) {
		accountError(w, 503, "Вход временно недоступен")
		return
	}
	if e != nil || !valid {
		accountError(w, 401, "Неверный email или пароль")
		return
	}
	a.establish(w, r, user)
}
func (a *accountsAPI) require(w http.ResponseWriter, r *http.Request) (studio.Account, string, bool) {
	user, token, e := a.identity(r)
	if e != nil {
		if errors.Is(e, redis.Nil) || errors.Is(e, pgx.ErrNoRows) {
			accountError(w, 401, "Войдите в аккаунт")
		} else {
			accountError(w, 503, "Сессия недоступна")
		}
		return user, "", false
	}
	return user, token, true
}
func (a *accountsAPI) studio(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	if !a.valid(r, false) {
		accountError(w, 403, "Недопустимый источник запроса")
		return
	}
	user, _, ok := a.require(w, r)
	if !ok {
		return
	}
	var cmd *studio.Command
	if r.URL.Path == "/api/command" && r.Method == "POST" {
		cmd = new(studio.Command)
		if !accountDecode(w, r, cmd) {
			accountError(w, 400, "Некорректная команда")
			return
		}
		switch cmd.Action {
		case "project", "episode", "shot", "select", "renameProject", "renameEpisode", "deleteProject", "deleteEpisode", "deleteTake":
		default:
			accountError(w, 403, "Операция пока недоступна")
			return
		}
	} else if r.URL.Path != "/api/state" || r.Method != "GET" {
		accountError(w, 404, "Ресурс не найден")
		return
	}
	s, id, e := a.repo.Do("account:"+user.ID, r.Header.Get("Idempotency-Key"), cmd)
	if e != nil {
		accountError(w, 409, "Не удалось выполнить операцию")
		return
	}
	if a.videoStages != nil && a.videoStages(r.Context(), user.ID, s) {
		s, _, e = a.repo.Do("account:"+user.ID, "", nil)
		if e != nil {
			accountError(w, 503, "Не удалось обновить кадры")
			return
		}
	}
	if s.Ledger == nil {
		s.Ledger = []studio.Entry{}
	}
	accountJSON(w, 200, map[string]any{"State": s, "ID": id, "Models": []studio.Model{}, "User": user.Username, "Users": []string{}})
}
func (a *accountsAPI) owner(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if a.legacy {
			next.ServeHTTP(w, r)
			return
		}
		if !a.valid(r, true) {
			accountError(w, 403, "Недопустимый источник запроса")
			return
		}
		_, token, ok := a.require(w, r)
		if !ok {
			return
		}
		scope := sha256.Sum256([]byte(token))
		next.ServeHTTP(w, happywan.WithOwnerScope(r, hex.EncodeToString(scope[:])))
	})
}
func configuredWebPort() int {
	p, _ := strconv.Atoi(os.Getenv("WEB_PORT"))
	if p < 1 || p > 65535 {
		return 3000
	}
	return p
}
