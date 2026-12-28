package happywan

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

const webPrefix = "/api/happywan"
const ownerCookie = "ff_happywan_owner"
const sessionLifetime = 8 * time.Hour

type ownerScopeKey struct{}

func WithOwnerScope(r *http.Request, scope string) *http.Request {
	return r.WithContext(context.WithValue(r.Context(), ownerScopeKey{}, scope))
}
func ownerScope(r *http.Request) string {
	scope, _ := r.Context().Value(ownerScopeKey{}).(string)
	return scope
}

type Web struct {
	workflow       *Workflow
	providers      map[string]*Workflow
	providerStates []ProviderInfo
	passwordHash   [32]byte
	hosts, origins map[string]bool
	mu             sync.Mutex
	tokenHash      [32]byte
	accountScope   string
	expires        time.Time
	failed         int
	failedReset    time.Time
	wake           chan string
}

// NewWeb creates a separate local owner-only API. A nil Workflow disables it.
// Password, session and provider key never appear in JSON.
func NewWeb(workflow *Workflow, password string, webPort, apiPort int) (*Web, error) {
	if webPort < 1 || webPort > 65535 || apiPort < 1 || apiPort > 65535 {
		return nil, errors.New("invalid loopback ports")
	}
	if workflow != nil && (workflow.Client == nil || workflow.DailyLimitMicroUSD <= 0 || utf8.RuneCountInString(password) < 16 || len(password) > 256) {
		return nil, errors.New("incomplete HappyWan owner configuration")
	}
	w := &Web{workflow: workflow, passwordHash: sha256.Sum256([]byte(password)), hosts: map[string]bool{}, origins: map[string]bool{}, wake: make(chan string, 1)}
	w.providers = map[string]*Workflow{}
	if workflow != nil {
		w.providers[workflow.Client.provider()] = workflow
	}
	for _, host := range []string{"127.0.0.1", "localhost"} {
		web := fmt.Sprintf("%s:%d", host, webPort)
		api := fmt.Sprintf("%s:%d", host, apiPort)
		w.hosts[web] = true
		w.hosts[api] = true
		w.origins["http://"+web] = true
	}
	return w, nil
}

type ProviderInfo struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Enabled    bool   `json:"enabled"`
	Configured bool   `json:"configured"`
	Reason     string `json:"reason,omitempty"`
	Region     string `json:"region,omitempty"`
}

func (w *Web) SetProviders(states []ProviderInfo, flows map[string]*Workflow) {
	w.providerStates = states
	w.providers = flows
}
func (w *Web) selectFlow(id string) *Workflow {
	if id == "" {
		return w.workflow
	}
	return w.providers[id]
}
func (w *Web) flowForJob(j Job) *Workflow {
	for _, flow := range w.providers {
		if flow.Client.endpoint == j.Endpoint {
			return flow
		}
	}
	return nil
}

type webConfig struct {
	Providers       []ProviderInfo `json:"providers"`
	DefaultProvider string         `json:"default_provider"`
	Enabled         bool           `json:"enabled"`
	Authenticated   bool           `json:"authenticated"`
	Region          string         `json:"region"`
}

func (w *Web) config(r *http.Request) webConfig {
	c := webConfig{Enabled: w.workflow != nil, Providers: w.providerStates, DefaultProvider: "openrouter"}
	if c.Providers == nil {
		c.Providers = []ProviderInfo{}
		for id, f := range w.providers {
			c.Providers = append(c.Providers, ProviderInfo{ID: id, Name: id, Enabled: true, Configured: true, Region: f.Client.region})
		}
	}
	if c.Enabled {
		c.Region = w.workflow.Client.region
		c.Authenticated = w.auth(r)
	}
	return c
}
func (w *Web) auth(r *http.Request) bool {
	c, err := r.Cookie(ownerCookie)
	if err != nil || len(c.Value) > 128 {
		return false
	}
	hash := sha256.Sum256([]byte(c.Value))
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.accountScope == ownerScope(r) && !w.expires.IsZero() && time.Now().Before(w.expires) && subtle.ConstantTimeCompare(hash[:], w.tokenHash[:]) == 1
}
func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

type webError struct {
	Error string  `json:"error"`
	Job   *webJob `json:"job,omitempty"`
}

func fail(w http.ResponseWriter, status int, msg string) { writeJSON(w, status, webError{Error: msg}) }
func decode(w http.ResponseWriter, r *http.Request, value any) bool {
	limit := int64(128 << 10)
	if r.Method == "POST" && (r.URL.Path == webPrefix+"/quote" || r.URL.Path == webPrefix+"/jobs" || r.URL.Path == "/api/video/quote" || r.URL.Path == "/api/video/jobs") {
		limit = maxReferenceBytes + (128 << 10)
	}
	r.Body = http.MaxBytesReader(w, r.Body, limit)
	d := json.NewDecoder(r.Body)
	d.DisallowUnknownFields()
	if d.Decode(value) != nil {
		return false
	}
	var extra any
	return d.Decode(&extra) == io.EOF
}
func (w *Web) validRequest(r *http.Request) bool {
	if !w.hosts[strings.ToLower(r.Host)] {
		return false
	}
	// Next rewrites destination Host but retains the original UI's host in
	// X-Forwarded-Host. Restrict both to the same loopback deployment.
	if forwarded := r.Header.Get("X-Forwarded-Host"); forwarded != "" && !w.hosts[strings.ToLower(forwarded)] {
		return false
	}
	if proto := r.Header.Get("X-Forwarded-Proto"); proto != "" && proto != "http" {
		return false
	}

	// Browser requests from any other origin/site must be denied.
	switch r.Header.Get("Sec-Fetch-Site") {
	case "", "same-origin", "none":
	default:
		return false
	}
	if r.Method == http.MethodGet || r.Method == http.MethodHead {
		return true
	}
	if r.Method != http.MethodPost || !w.origins[r.Header.Get("Origin")] || r.Header.Get("X-Frameflow-HappyWan") != "1" {
		return false
	}
	typ, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	return err == nil && typ == "application/json"
}
func (w *Web) login(out http.ResponseWriter, r *http.Request) {
	var body struct {
		Password string `json:"password"`
	}
	if !decode(out, r, &body) || len(body.Password) > 256 {
		fail(out, 400, "Некорректный запрос")
		return
	}
	hash := sha256.Sum256([]byte(body.Password))
	w.mu.Lock()
	now := time.Now()
	if now.After(w.failedReset) {
		w.failed = 0
		w.failedReset = now.Add(5 * time.Minute)
	}
	if w.failed >= 5 {
		w.mu.Unlock()
		fail(out, 429, "Слишком много попыток. Повторите через 5 минут.")
		return
	}
	if subtle.ConstantTimeCompare(hash[:], w.passwordHash[:]) != 1 {
		w.failed++
		w.mu.Unlock()
		fail(out, 401, "Неверный пароль владельца")
		return
	}
	token := rand.Text()
	w.tokenHash = sha256.Sum256([]byte(token))
	w.accountScope = ownerScope(r)
	w.expires = now.Add(sessionLifetime)
	w.failed = 0
	w.mu.Unlock()
	http.SetCookie(out, &http.Cookie{Name: ownerCookie, Value: token, Path: webPrefix, HttpOnly: true, SameSite: http.SameSiteStrictMode, MaxAge: int(sessionLifetime.Seconds())})
	c := w.config(r)
	c.Authenticated = true
	writeJSON(out, 200, c)
}
func (w *Web) logout(out http.ResponseWriter, r *http.Request) {
	w.mu.Lock()
	w.tokenHash = [32]byte{}
	w.accountScope = ""
	w.expires = time.Time{}
	w.mu.Unlock()
	http.SetCookie(out, &http.Cookie{Name: ownerCookie, Path: webPrefix, HttpOnly: true, SameSite: http.SameSiteStrictMode, MaxAge: -1})
	writeJSON(out, 200, w.config(r))
}

type webInput struct {
	Provider   string  `json:"provider,omitempty"`
	Model      string  `json:"model,omitempty"`
	Prompt     string  `json:"prompt"`
	Ratio      string  `json:"ratio"`
	Resolution string  `json:"resolution"`
	Duration   int     `json:"duration"`
	Audio      *bool   `json:"audio"`
	Media      []Media `json:"media,omitempty"`
}

func (v webInput) request() Request {
	audio := true
	if v.Audio != nil {
		audio = *v.Audio
	}
	r := NewRequest(v.Prompt, v.Ratio, v.Resolution, v.Duration, audio, v.Media)
	if v.Model != "" {
		r.Model = v.Model
	}
	return r
}

type webQuote struct {
	Provider          string `json:"provider"`
	EstimatedMicroUSD int64  `json:"estimated_micro_usd"`
	EstimatedUSD      string `json:"estimated_usd"`
	Region            string `json:"region"`
	Model             string `json:"model"`
}
type webJob struct {
	ShotID            string     `json:"shot_id,omitempty"`
	Provider          string     `json:"provider"`
	Model             string     `json:"model"`
	GenerationID      string     `json:"generation_id,omitempty"`
	ActualCost        *float64   `json:"actual_cost_usd,omitempty"`
	ID                string     `json:"id"`
	Status            string     `json:"status"`
	TaskID            string     `json:"task_id,omitempty"`
	RequestID         string     `json:"request_id,omitempty"`
	EstimatedMicroUSD int64      `json:"estimated_micro_usd"`
	Created           time.Time  `json:"created"`
	LastPoll          *time.Time `json:"last_poll,omitempty"`
	Output            string     `json:"output,omitempty"`
	UsageDuration     float64    `json:"usage_duration,omitempty"`
	LastError         string     `json:"last_error,omitempty"`
}

func expose(j Job) webJob {
	value := webJob{ShotID: j.ShotID, ID: j.ID, Status: j.Status, TaskID: j.TaskID, RequestID: j.RequestID, EstimatedMicroUSD: j.EstimatedMicroUSD, Created: j.Created, Output: j.Output, UsageDuration: j.UsageDuration, LastError: j.LastError}
	value.Provider = j.Provider
	if value.Provider == "" {
		value.Provider = "happywan"
	}
	value.Model = j.Model
	if value.Model == "" {
		value.Model = Model
	}
	value.GenerationID = j.GenerationID
	value.ActualCost = j.ActualCost
	if !j.LastPoll.IsZero() {
		value.LastPoll = &j.LastPoll
	}
	return value
}
func (w *Web) quote(out http.ResponseWriter, r *http.Request) {
	var v struct {
		webInput
		ReferenceCount *int `json:"reference_count"`
	}
	if !decode(out, r, &v) {
		fail(out, 400, "Некорректные параметры генерации")
		return
	}
	flow := w.selectFlow(v.Provider)
	if flow == nil {
		fail(out, 503, "Провайдер не настроен")
		return
	}
	req := v.request()
	normalizeRequest(flow, &req)
	count := 0
	if v.ReferenceCount != nil {
		count = *v.ReferenceCount
		req.Input.Prompt = "estimate"
	}
	cost, err := flow.Client.estimate(r.Context(), req, count)
	if err != nil {
		fail(out, 400, "Проверьте длительность, формат, разрешение, описание и тип референсов")
		return
	}
	writeJSON(out, 200, webQuote{flow.Client.provider(), cost, fmt.Sprintf("%d.%06d", cost/1_000_000, cost%1_000_000), flow.Client.region, req.Model})
}
func (w *Web) submit(out http.ResponseWriter, r *http.Request) {
	var v struct {
		webInput
		ID        string `json:"id"`
		Confirmed int64  `json:"confirmed_micro_usd"`
		ShotID    string `json:"shot_id,omitempty"`
	}
	if !decode(out, r, &v) || !taskIDPattern.MatchString(v.ID) {
		fail(out, 400, "Некорректные параметры генерации")
		return
	}
	flow := w.selectFlow(v.Provider)
	if flow == nil {
		fail(out, 503, "Провайдер не настроен")
		return
	}
	req := v.request()
	normalizeRequest(flow, &req)
	// Finish persisting a provider task ID even if the browser navigate/reloads.
	// The provider HTTP request is bounded independently by Client timeout.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 35*time.Second)
	defer cancel()
	j, err := flow.submit(ctx, v.ID, req, v.Confirmed, v.ShotID)
	if err != nil {
		if j.ID == "" && (strings.Contains(err.Error(), "exact cost confirmation") || strings.Contains(err.Error(), "unsupported") || strings.Contains(err.Error(), "invalid frame") || strings.Contains(err.Error(), "price unavailable")) {
			fail(out, 400, "Проверьте параметры и подтвердите актуальную стоимость")
			return
		}
		msg := "Не удалось начать генерацию: проверьте лимит или незавершённую задачу"
		if j.ID != "" {
			v := expose(j)
			if j.Status == "failed" {
				writeJSON(out, 400, webError{"Запрос отклонён провайдером до запуска.", &v})
				return
			}
			writeJSON(out, 409, webError{"Статус отправки не подтверждён. Не запускайте повторно.", &v})
			return
		}
		fail(out, 409, msg)
		return
	}
	w.trigger(j.ID)
	writeJSON(out, 200, expose(j))
}
func (w *Web) list(out http.ResponseWriter) {
	jobs, err := w.workflow.List()
	if err != nil {
		fail(out, 500, "Не удалось прочитать историю")
		return
	}
	result := make([]webJob, 0, len(jobs))
	for _, j := range jobs {
		if !j.Speech {
			result = append(result, expose(j))
		}
	}
	writeJSON(out, 200, map[string]any{"jobs": result})
}
func (w *Web) status(out http.ResponseWriter, id string, poll bool) {
	j, err := w.workflow.Inspect(id)
	if errors.Is(err, os.ErrNotExist) {
		fail(out, 404, "Задача не найдена")
		return
	}
	if err != nil {
		fail(out, 500, "Не удалось прочитать задачу")
		return
	}
	if j.Speech {
		fail(out, 404, "Задача не найдена")
		return
	}
	if poll && !j.Terminal() {
		if j.TaskID == "" {
			v := expose(j)
			writeJSON(out, 409, webError{"Нужна сверка задачи в кабинете. Не запускайте повторно.", &v})
			return
		}
		w.trigger(j.ID)
	}
	writeJSON(out, 200, expose(j))
}
func (w *Web) file(out http.ResponseWriter, r *http.Request, id string) {
	f, info, err := w.workflow.OpenResult(id)
	if err != nil {
		fail(out, 404, "Готовый файл не найден")
		return
	}
	defer f.Close()
	out.Header().Set("Content-Type", "video/mp4")
	if r.URL.Query().Get("download") == "1" {
		out.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", id+".mp4"))
	}
	http.ServeContent(out, r, id+".mp4", info.ModTime(), f)
}
func (w *Web) ServeHTTP(out http.ResponseWriter, r *http.Request) {
	out.Header().Set("Cache-Control", "private, no-store")
	out.Header().Set("X-Content-Type-Options", "nosniff")
	out.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
	out.Header().Set("Referrer-Policy", "no-referrer")
	if !w.validRequest(r) {
		fail(out, 403, "Доступ разрешён только из локальной студии")
		return
	}
	path := strings.TrimPrefix(r.URL.Path, webPrefix)
	if path == "/config" && r.Method == "GET" {
		writeJSON(out, 200, w.config(r))
		return
	}
	if w.workflow == nil {
		fail(out, 503, "Личный HappyWan не настроен")
		return
	}
	if path == "/login" && r.Method == "POST" {
		w.login(out, r)
		return
	}
	if !w.auth(r) {
		fail(out, 401, "Войдите как владелец")
		return
	}
	switch {
	case path == "/logout" && r.Method == "POST":
		var empty struct{}
		if !decode(out, r, &empty) {
			fail(out, 400, "Некорректный запрос")
			return
		}
		w.logout(out, r)
	case path == "/models" && r.Method == "GET":
		flow := w.selectFlow(r.URL.Query().Get("provider"))
		if flow == nil {
			fail(out, 503, "Провайдер не настроен")
			return
		}
		models, err := flow.Client.Models(r.Context())
		if err != nil {
			fail(out, 503, "Каталог временно недоступен")
			return
		}
		writeJSON(out, 200, map[string]any{"models": models})
	case path == "/quote" && r.Method == "POST":
		w.quote(out, r)
	case path == "/jobs" && r.Method == "GET":
		w.list(out)
	case path == "/jobs" && r.Method == "POST":
		w.submit(out, r)
	case strings.HasPrefix(path, "/jobs/"):
		parts := strings.Split(strings.TrimPrefix(path, "/jobs/"), "/")
		if len(parts) < 1 || !taskIDPattern.MatchString(parts[0]) {
			fail(out, 404, "Задача не найдена")
			return
		}
		if len(parts) == 1 && r.Method == "GET" {
			w.status(out, parts[0], false)
			return
		}
		if len(parts) == 2 && parts[1] == "poll" && r.Method == "POST" {
			var empty struct{}
			if !decode(out, r, &empty) {
				fail(out, 400, "Некорректный запрос")
				return
			}
			w.status(out, parts[0], true)
			return
		}
		if len(parts) == 2 && parts[1] == "file" && (r.Method == "GET" || r.Method == "HEAD") {
			w.file(out, r, parts[0])
			return
		}
		fail(out, 404, "Ресурс не найден")
	default:
		fail(out, 404, "Ресурс не найден")
	}
}
func (w *Web) trigger(id string) {
	select {
	case w.wake <- id:
	default:
	}
}
func (w *Web) advance(ctx context.Context, id string) {
	j, e := w.workflow.Inspect(id)
	if e != nil || j.Terminal() || j.TaskID == "" {
		return
	}
	// All errors remain retryable without another paid POST.
	if flow := w.flowForJob(j); flow != nil {
		_, _ = flow.Advance(ctx, id)
	}
}
func (w *Web) scan(ctx context.Context) {
	jobs, e := w.workflow.List()
	if e != nil {
		return
	}
	for _, j := range jobs {
		if ctx.Err() != nil {
			return
		}
		if j.Status == "pending" || j.Status == "running" || j.Status == "download_pending" {
			w.advance(ctx, j.ID)
		}
	}
}

// Run resumes known tasks even when the browser is closed. It never submits.
func (w *Web) Run(ctx context.Context) {
	if w.workflow == nil {
		return
	}
	ticker := time.NewTicker(PollInterval)
	defer ticker.Stop()
	w.scan(ctx)
	for {
		select {
		case <-ctx.Done():
			return
		case id := <-w.wake:
			w.advance(ctx, id)
		case <-ticker.C:
			w.scan(ctx)
		}
	}
}

func normalizeRequest(flow *Workflow, r *Request) {
	if flow.Client.router {
		r.Parameters.Resolution = strings.ToLower(r.Parameters.Resolution)
		if r.Parameters.Resolution == "4k" {
			r.Parameters.Resolution = "4K"
		}
		if r.Parameters.Resolution == "2k" {
			r.Parameters.Resolution = "2K"
		}
	} else {
		r.Parameters.Resolution = strings.ToUpper(r.Parameters.Resolution)
	}
}
