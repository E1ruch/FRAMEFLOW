package happywan

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

const ownerPassword = "test-owner-password-123"
const inputJSON = `"prompt":"cinematic scene","ratio":"9:16","resolution":"720P","duration":5,"audio":true`

func webRequest(w *Web, method, path, body string, cookie *http.Cookie) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, "http://127.0.0.1:8091/api/happywan"+path, strings.NewReader(body))
	// The destination Host is rewritten by the development proxy; the browser
	// Origin still identifies the real UI. This is intentionally not relaxed.
	r.Header.Set("Origin", "http://localhost:3000")
	r.Header.Set("X-Forwarded-Host", "localhost:3000")
	r.Header.Set("X-Forwarded-Proto", "http")
	r.Header.Set("Sec-Fetch-Site", "same-origin")
	if method == "POST" {
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("X-Frameflow-HappyWan", "1")
	}
	if cookie != nil {
		r.AddCookie(cookie)
	}
	out := httptest.NewRecorder()
	w.ServeHTTP(out, r)
	return out
}
func mustWeb(t *testing.T, workflow *Workflow) *Web {
	t.Helper()
	w, e := NewWeb(workflow, ownerPassword, 3000, 8091)
	if e != nil {
		t.Fatal(e)
	}
	return w
}
func loginWeb(t *testing.T, w *Web) *http.Cookie {
	t.Helper()
	res := webRequest(w, "POST", "/login", `{"password":"`+ownerPassword+`"}`, nil)
	if res.Code != 200 || len(res.Result().Cookies()) != 1 {
		t.Fatal(res.Code, res.Body.String())
	}
	c := res.Result().Cookies()[0]
	if c.Name != ownerCookie || !c.HttpOnly || c.SameSite != http.SameSiteStrictMode || c.Path != "/api/happywan" || c.Domain != "" || c.MaxAge <= 0 || strings.Contains(res.Body.String(), c.Value) {
		t.Fatal("unsafe session")
	}
	return c
}
func TestWebDisabledByDefault(t *testing.T) {
	w := mustWeb(t, nil)
	res := webRequest(w, "GET", "/config", "", nil)
	if res.Code != 200 || !strings.Contains(res.Body.String(), `"enabled":false`) {
		t.Fatal(res.Code, res.Body.String())
	}
	if res = webRequest(w, "POST", "/jobs", `{}`, nil); res.Code != 503 {
		t.Fatal(res.Code)
	}
}
func TestWebOwnerSessionAndCSRF(t *testing.T) {
	workflow, _ := fixture(t)
	w := mustWeb(t, workflow)
	res := webRequest(w, "GET", "/jobs", "", &http.Cookie{Name: "ff_session", Value: "demo-session"})
	if res.Code != 401 {
		t.Fatal("demo cookie authorised", res.Code)
	}
	cookie := loginWeb(t, w)
	for _, test := range []struct{ host, origin, site, header, typ string }{
		{"attacker.example", "http://localhost:3000", "same-origin", "1", "application/json"},
		{"127.0.0.1:8091", "http://attacker.example", "cross-site", "1", "application/json"},
		{"127.0.0.1:8091", "http://localhost:3000", "same-site", "1", "application/json"},
		{"127.0.0.1:8091", "http://localhost:3000", "same-origin", "", "application/json"},
		{"127.0.0.1:8091", "", "same-origin", "1", "application/json"},
		{"127.0.0.1:8091", "http://localhost:3000", "same-origin", "1", "text/plain"},
	} {
		r := httptest.NewRequest("POST", "http://"+test.host+"/api/happywan/quote", strings.NewReader("{"+inputJSON+"}"))
		r.Header.Set("Origin", test.origin)
		r.Header.Set("Sec-Fetch-Site", test.site)
		r.Header.Set("X-Frameflow-HappyWan", test.header)
		r.Header.Set("Content-Type", test.typ)
		r.AddCookie(cookie)
		out := httptest.NewRecorder()
		w.ServeHTTP(out, r)
		if out.Code != 403 {
			t.Fatalf("invalid request accepted: %+v %d", test, out.Code)
		}
	}
	// Legitimate proxied requests and config with a distinct cookie.
	res = webRequest(w, "GET", "/config", "", cookie)
	if res.Code != 200 || !strings.Contains(res.Body.String(), `"authenticated":true`) {
		t.Fatal(res.Code, res.Body.String())
	}
	res = webRequest(w, "POST", "/logout", "{}", cookie)
	if res.Code != 200 || res.Result().Cookies()[0].MaxAge >= 0 {
		t.Fatal(res.Code)
	}
	if res = webRequest(w, "GET", "/jobs", "", cookie); res.Code != 401 {
		t.Fatal("logout did not revoke session", res.Code)
	}
	for range 5 {
		if res = webRequest(w, "POST", "/login", `{"password":"wrong"}`, nil); res.Code != 401 {
			t.Fatal(res.Code)
		}
	}
	if res = webRequest(w, "POST", "/login", `{"password":"wrong"}`, nil); res.Code != 429 {
		t.Fatal("brute force not limited", res.Code)
	}
}
func TestWebQuoteSubmitPollFile(t *testing.T) {
	workflow, now := fixture(t)
	w := mustWeb(t, workflow)
	posts, polls, downloads := 0, 0, 0
	workflow.Client.api.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		if r.Method == "POST" {
			posts++
			return response(200, `{"output":{"task_id":"task-1","task_status":"PENDING"}}`), nil
		}
		polls++
		if polls == 1 {
			return response(200, `{"output":{"task_id":"task-1","task_status":"RUNNING"}}`), nil
		}
		return response(200, `{"output":{"task_id":"task-1","task_status":"SUCCEEDED","video_url":"https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/out.mp4?secret=x"},"usage":{"duration":5}}`), nil
	})
	workflow.Client.media.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		downloads++
		return response(200, "0000ftypisomVIDEO"), nil
	})
	cookie := loginWeb(t, w)
	res := webRequest(w, "POST", "/quote", "{"+inputJSON+"}", cookie)
	if res.Code != 200 || !strings.Contains(res.Body.String(), `"estimated_micro_usd":412565`) || posts != 0 {
		t.Fatal(res.Code, res.Body.String(), posts)
	}
	submit := `{"id":"scene-1","confirmed_micro_usd":412565,` + inputJSON + "}"
	if res = webRequest(w, "POST", "/jobs", strings.Replace(submit, "412565", "1", 1), cookie); res.Code != 400 || posts != 0 {
		t.Fatal("unconfirmed spend", res.Code, posts)
	}
	if res = webRequest(w, "POST", "/jobs", submit, nil); res.Code != 401 || posts != 0 {
		t.Fatal(res.Code, posts)
	}
	if res = webRequest(w, "POST", "/jobs", submit, cookie); res.Code != 200 || posts != 1 {
		t.Fatal(res.Code, res.Body.String(), posts)
	}
	var initial webJob
	if e := json.Unmarshal(res.Body.Bytes(), &initial); e != nil || initial.Status != "pending" || initial.TaskID != "task-1" {
		t.Fatal(initial, e)
	}
	if strings.Contains(res.Body.String(), "test-secret") || strings.Contains(res.Body.String(), "request_hash") || strings.Contains(res.Body.String(), "endpoint") {
		t.Fatal("private provider fields exposed")
	}
	if res = webRequest(w, "POST", "/jobs", submit, cookie); res.Code != 200 || posts != 1 {
		t.Fatal(res.Code, posts)
	}
	if res = webRequest(w, "POST", "/jobs", strings.Replace(submit, "cinematic scene", "different scene", 1), cookie); res.Code != 409 || posts != 1 {
		t.Fatal(res.Code, posts)
	}
	if res = webRequest(w, "GET", "/jobs", "", cookie); res.Code != 200 || !strings.Contains(res.Body.String(), "scene-1") {
		t.Fatal(res.Code, res.Body.String())
	}
	if res = webRequest(w, "POST", "/jobs/scene-1/poll", "{}", cookie); res.Code != 200 {
		t.Fatal(res.Code)
	}
	// Worker is independent of browser, resumes persisted tasks without POST.
	w.scan(context.Background())
	if res = webRequest(w, "GET", "/jobs/scene-1", "", cookie); res.Code != 200 || !strings.Contains(res.Body.String(), `"status":"running"`) {
		t.Fatal(res.Code, res.Body.String())
	}
	w.scan(context.Background())
	if polls != 1 {
		t.Fatal("poll not throttled")
	}
	*now = now.Add(15 * time.Second)
	w.scan(context.Background())
	if res = webRequest(w, "GET", "/jobs/scene-1", "", cookie); res.Code != 200 || !strings.Contains(res.Body.String(), `"status":"succeeded"`) || polls != 2 || downloads != 1 || posts != 1 {
		t.Fatal(res.Code, res.Body.String(), posts, polls, downloads)
	}
	if res = webRequest(w, "GET", "/jobs/scene-1/file", "", nil); res.Code != 401 {
		t.Fatal("file leaked")
	}
	if res = webRequest(w, "GET", "/jobs/scene-1/file?download=1", "", cookie); res.Code != 200 || res.Body.String() != "0000ftypisomVIDEO" || !strings.Contains(res.Header().Get("Content-Disposition"), "attachment") {
		t.Fatal(res.Code, res.Body.String())
	}
	r := httptest.NewRequest("GET", "http://127.0.0.1:8091/api/happywan/jobs/scene-1/file", nil)
	r.AddCookie(cookie)
	r.Header.Set("Range", "bytes=4-7")
	out := httptest.NewRecorder()
	w.ServeHTTP(out, r)
	if out.Code != 206 || out.Body.String() != "ftyp" {
		t.Fatal(out.Code, out.Body.String())
	}
}
func TestWebWorkerResumesWithoutBrowser(t *testing.T) {
	workflow, _ := fixture(t)
	posts, polls := 0, 0
	workflow.Client.api.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		if r.Method == "POST" {
			posts++
			return response(200, `{"output":{"task_id":"task-resume","task_status":"PENDING"}}`), nil
		}
		polls++
		return response(200, `{"output":{"task_id":"task-resume","task_status":"SUCCEEDED","video_url":"https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/out.mp4"}}`), nil
	})
	workflow.Client.media.Transport = roundTrip(func(r *http.Request) (*http.Response, error) { return response(200, "0000ftypisomVIDEO"), nil })
	if _, e := workflow.Submit(context.Background(), "resume", req(), 412565); e != nil {
		t.Fatal(e)
	}
	w := mustWeb(t, workflow)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	done := make(chan struct{})
	go func() { w.Run(ctx); close(done) }()
	deadline := time.Now().Add(2 * time.Second)
	for {
		j, e := workflow.Inspect("resume")
		if e != nil {
			t.Fatal(e)
		}
		if j.Status == "succeeded" {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("worker did not resume persisted task")
		}
		time.Sleep(10 * time.Millisecond)
	}
	cancel()
	<-done
	if posts != 1 || polls != 1 {
		t.Fatal(posts, polls)
	}
}
