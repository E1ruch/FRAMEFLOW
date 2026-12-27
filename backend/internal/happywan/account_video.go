package happywan

import (
	"context"
	"errors"
	"net/http"
	"strings"
)

// AccountVideo has its own mandatory server-side authorizer, independent of
// the owner-only API. The authorizer verifies the actual account session and
// request origin on every request; callers cannot authenticate with headers alone.
type AccountVideo struct {
	flow       *Workflow
	operations *Web
	authorize  func(*http.Request) bool
}

func NewAccountVideo(flow *Workflow, authorize func(*http.Request) bool) (*AccountVideo, error) {
	if flow == nil || authorize == nil {
		return nil, errors.New("account flow and server authorizer required")
	}
	ops := &Web{workflow: flow, providers: map[string]*Workflow{}, wake: make(chan string, 1)}
	if flow.Client != nil {
		ops.providers["openrouter"] = flow
	}
	return &AccountVideo{flow: flow, operations: ops, authorize: authorize}, nil
}
func (v *AccountVideo) ServeHTTP(out http.ResponseWriter, r *http.Request) {
	out.Header().Set("Cache-Control", "private, no-store")
	out.Header().Set("X-Content-Type-Options", "nosniff")
	out.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
	out.Header().Set("Referrer-Policy", "no-referrer")
	if !v.authorize(r) {
		fail(out, 401, "Войдите в аккаунт")
		return
	}
	path := strings.TrimPrefix(r.URL.Path, "/api/video")
	enabled := v.flow.Client != nil
	if path == "/config" && r.Method == "GET" {
		writeJSON(out, 200, webConfig{Enabled: enabled, Authenticated: true, Region: "https://openrouter.ai", DefaultProvider: "openrouter", Providers: []ProviderInfo{{ID: "openrouter", Name: "OpenRouter", Enabled: enabled, Configured: enabled, Region: "https://openrouter.ai"}}})
		return
	}
	switch {
	case path == "/models" && r.Method == "GET":
		if !enabled {
			fail(out, 503, "Подключите OpenRouter в настройках")
			return
		}
		if p := r.URL.Query().Get("provider"); p != "" && p != "openrouter" {
			fail(out, 400, "Недоступный провайдер")
			return
		}
		models, e := v.flow.Client.Models(r.Context())
		if e != nil {
			fail(out, 503, "Каталог временно недоступен")
			return
		}
		writeJSON(out, 200, map[string]any{"models": models})
	case path == "/quote" && r.Method == "POST":
		if !enabled {
			fail(out, 503, "Подключите OpenRouter в настройках")
			return
		}
		v.operations.quote(out, r)
	case path == "/jobs" && r.Method == "POST":
		if !enabled {
			fail(out, 503, "Подключите OpenRouter в настройках")
			return
		}
		v.operations.submit(out, r)
	case path == "/jobs" && r.Method == "GET":
		v.operations.list(out)
	case strings.HasPrefix(path, "/jobs/"):
		parts := strings.Split(strings.TrimPrefix(path, "/jobs/"), "/")
		if len(parts) < 1 || !taskIDPattern.MatchString(parts[0]) {
			fail(out, 404, "Задача не найдена")
			return
		}
		if len(parts) == 1 && r.Method == "GET" {
			v.operations.status(out, parts[0], false)
			return
		}
		if len(parts) == 2 && parts[1] == "poll" && r.Method == "POST" {
			if !enabled {
				fail(out, 503, "Подключите OpenRouter в настройках")
				return
			}
			var empty struct{}
			if !decode(out, r, &empty) {
				fail(out, 400, "Некорректный запрос")
				return
			}
			v.operations.status(out, parts[0], true)
			return
		}
		if len(parts) == 2 && parts[1] == "file" && (r.Method == "GET" || r.Method == "HEAD") {
			v.operations.file(out, r, parts[0])
			return
		}
		fail(out, 404, "Ресурс не найден")
	default:
		fail(out, 404, "Ресурс не найден")
	}
}

// PollKnown is invoked by the account-scoped server worker, never from a
// client-supplied account ID. It only retrieves known tasks; no paid submit.
func (v *AccountVideo) PollKnown(ctx context.Context, manual bool) {
	if v.flow.Client == nil {
		return
	}
	jobs, e := v.flow.List()
	if e != nil {
		return
	}
	for _, j := range jobs {
		if ctx.Err() != nil {
			return
		}
		if j.Status == "pending" || j.Status == "running" || j.Status == "download_pending" || (manual && j.Status == "unknown" && j.TaskID != "") {
			v.operations.advance(ctx, j.ID)
		}
	}
}
