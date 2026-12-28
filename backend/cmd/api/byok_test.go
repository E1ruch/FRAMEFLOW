package main

import (
	"context"
	"encoding/base64"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"frameflow/internal/happywan"
	"frameflow/internal/studio"
	"github.com/jackc/pgx/v5"
)

type fakeKeys map[string]studio.ProviderKey

func (k fakeKeys) ProviderKey(_ context.Context, id string) (studio.ProviderKey, error) {
	if v, ok := k[id]; ok {
		return v, nil
	}
	return studio.ProviderKey{}, pgx.ErrNoRows
}
func (k fakeKeys) SaveProviderKey(_ context.Context, v studio.ProviderKey) error {
	k[v.AccountID] = v
	return nil
}
func (k fakeKeys) DeleteProviderKey(_ context.Context, id string) error { delete(k, id); return nil }
func (k fakeKeys) ProviderKeyAccounts(_ context.Context) ([]string, error) {
	ids := []string{}
	for id := range k {
		ids = append(ids, id)
	}
	return ids, nil
}

type byokTransport func(*http.Request) (*http.Response, error)

func (f byokTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func mockReply(code int, body string) *http.Response {
	return &http.Response{StatusCode: code, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(body)), ContentLength: int64(len(body))}
}

const keyA = "sk-or-v1-account-a-mock-secret"
const keyB = "sk-or-v1-account-b-mock-secret"
const invalidKey = "sk-or-v1-invalid-test-key"
const byokCatalog = `{"data":[{"id":"x-ai/grok-imagine-video-1.5-lite","name":"Grok Lite","supported_durations":[5],"supported_resolutions":["720p"],"supported_aspect_ratios":["9:16"],"generate_audio":true,"output_modalities":[{"supported_parameters":{"generate_audio":{"type":"boolean"}}}],"pricing_skus":{"cents_per_video_output_second_720p":"3"}}]}`

func byokRequest(h http.Handler, method, path, body string, c *http.Cookie) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, "http://127.0.0.1:8091"+path, strings.NewReader(body))
	r.Header.Set("X-Forwarded-Host", "localhost:3000")
	r.Header.Set("Sec-Fetch-Site", "same-origin")
	if method == "POST" || method == "DELETE" {
		r.Header.Set("Origin", "http://localhost:3000")
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("X-Frameflow", "account")
	}
	if c != nil {
		r.AddCookie(c)
	}
	out := httptest.NewRecorder()
	h.ServeHTTP(out, r)
	return out
}
func fixtureBYOK(t *testing.T) (*byokManager, *accountsAPI, fakeKeys) {
	a, _ := fixtureAccounts(t)
	vault, e := newKeyVault(base64.StdEncoding.EncodeToString(make([]byte, 32)))
	if e != nil {
		t.Fatal(e)
	}
	keys := fakeKeys{}
	m := newBYOK(a, keys, t.TempDir(), vault, 1000000)
	return m, a, keys
}
func TestBYOKKeyAndAccountIsolation(t *testing.T) {
	m, a, keys := fixtureBYOK(t)
	posts := 0
	var providerID string
	m.newClient = func(key, version string) (*happywan.Client, error) {
		return happywan.NewAccountOpenRouter(key, version, byokTransport(func(r *http.Request) (*http.Response, error) {
			if r.URL.Host != "openrouter.ai" || r.Header.Get("Authorization") != "Bearer "+key {
				t.Fatal("invalid provider auth")
			}
			switch r.URL.Path {
			case "/api/v1/credits":
				if key != keyA {
					return mockReply(403, ""), nil
				}
				return mockReply(200, `{"data":{"total_credits":10,"total_usage":1.25}}`), nil
			case "/api/v1/key":
				if key == invalidKey {
					return mockReply(401, ""), nil
				}
				return mockReply(200, `{"data":{"usage":1.25,"limit":5,"limit_remaining":3.75,"label":"`+key+`","hash":"secret-hash"}}`), nil
			case "/api/v1/videos/models":
				return mockReply(200, byokCatalog), nil
			case "/api/v1/videos":
				posts++
				if key != keyA {
					t.Fatal("wrong account key used")
				}
				providerID = r.Header.Get("Idempotency-Key")
				if !strings.HasPrefix(providerID, "ff-byok-") {
					t.Fatal("unscoped provider key")
				}
				return mockReply(202, `{"id":"provider-a","status":"pending","polling_url":"https://openrouter.ai/api/v1/videos/provider-a"}`), nil
			case "/api/v1/videos/provider-a":
				return mockReply(200, `{"id":"provider-a","status":"completed","unsigned_urls":["https://openrouter.ai/api/v1/videos/provider-a/content?index=0"],"usage":{"cost":0.15}}`), nil
			case "/api/v1/videos/provider-a/content":
				return mockReply(200, "0000ftypisomVIDEO"), nil
			default:
				t.Fatal("unexpected endpoint", r.URL.Path)
				return nil, nil
			}
		}))
	}
	first := registerTest(t, a, "Alice", "alice@example.test")
	second := registerTest(t, a, "Bob", "bob@example.test")
	settings := http.HandlerFunc(m.settings)
	video := http.HandlerFunc(m.video)
	if r := byokRequest(settings, "GET", "/api/account/openrouter", "", nil); r.Code != 401 {
		t.Fatal(r.Code)
	}
	if r := byokRequest(settings, "GET", "/api/account/openrouter", "", first); r.Code != 200 || !strings.Contains(r.Body.String(), `"available":true`) || !strings.Contains(r.Body.String(), `"configured":false`) {
		t.Fatal(r.Code, r.Body.String())
	}
	if r := byokRequest(settings, "POST", "/api/account/openrouter", `{"api_key":"`+invalidKey+`"}`, first); r.Code != 400 || len(keys) != 0 {
		t.Fatal(r.Code)
	}
	for _, item := range []struct {
		cookie *http.Cookie
		key    string
	}{{first, keyA}, {second, keyB}} {
		r := byokRequest(settings, "POST", "/api/account/openrouter", `{"api_key":"`+item.key+`"}`, item.cookie)
		if r.Code != 200 || strings.Contains(r.Body.String(), item.key) || strings.Contains(r.Body.String(), "secret-hash") || !strings.Contains(r.Body.String(), "3.75") {
			t.Fatal(r.Code, r.Body.String())
		}
	}
	for cookie, want := range map[*http.Cookie]string{first: "8.75", second: "null"} {
		if r := byokRequest(settings, "GET", "/api/account/openrouter?balance=1", "", cookie); r.Code != 200 || !strings.Contains(r.Body.String(), `"balance_usd":`+want) {
			t.Fatal(r.Code, r.Body.String())
		}
	}
	if string(keys["alice"].Ciphertext) == keyA || strings.Contains(string(keys["alice"].Ciphertext), keyA) {
		t.Fatal("plaintext stored")
	}
	if k, e := m.vault.open(keys["alice"]); e != nil || k != keyA {
		t.Fatal("decrypt failed")
	}
	wrong := keys["alice"]
	wrong.AccountID = "bob"
	if _, e := m.vault.open(wrong); e == nil {
		t.Fatal("ciphertext transferable")
	}
	if r := byokRequest(video, "GET", "/api/video/models?provider=openrouter", "", first); r.Code != 200 || !strings.Contains(r.Body.String(), "Grok Lite") {
		t.Fatal(r.Code, r.Body.String())
	}
	payload := `{"provider":"openrouter","model":"x-ai/grok-imagine-video-1.5-lite","prompt":"scene","ratio":"9:16","resolution":"720p","duration":5,"audio":true`
	preview := strings.Replace(payload, `"prompt":"scene"`, `"reference_count":0`, 1)
	if r := byokRequest(video, "POST", "/api/video/quote", preview+"}", first); r.Code != 200 || !strings.Contains(r.Body.String(), "150000") || posts != 0 {
		t.Fatal(r.Code, r.Body.String())
	}
	if r := byokRequest(video, "POST", "/api/video/jobs", preview+`,"id":"bad","confirmed_micro_usd":150000}`, first); r.Code != 400 || posts != 0 {
		t.Fatal("preview was accepted for submit")
	}
	if r := byokRequest(video, "POST", "/api/video/quote", payload+"}", first); r.Code != 200 || !strings.Contains(r.Body.String(), "150000") {
		t.Fatal(r.Code, r.Body.String())
	}
	if r := byokRequest(video, "POST", "/api/video/jobs", payload+`,"id":"job-a","confirmed_micro_usd":150000}`, first); r.Code != 200 || posts != 1 {
		t.Fatal(r.Code, r.Body.String())
	}
	if r := byokRequest(settings, "DELETE", "/api/account/openrouter", "{}", first); r.Code != 409 {
		t.Fatal("active key deleted", r.Code)
	}
	if r := byokRequest(video, "GET", "/api/video/jobs/job-a", "", second); r.Code != 404 {
		t.Fatal("cross-account status", r.Code)
	}
	if r := byokRequest(video, "POST", "/api/video/jobs/job-a/poll", "{}", second); r.Code != 404 {
		t.Fatal("cross-account poll", r.Code)
	}
	if r := byokRequest(video, "GET", "/api/video/jobs/job-a/file", "", second); r.Code != 404 {
		t.Fatal("cross-account file", r.Code)
	}
	if r := accountRequest(http.HandlerFunc(a.auth), "POST", "/api/auth/logout", "{}", first); r.Code != 200 {
		t.Fatal(r.Code)
	}
	m.poll(context.Background(), "alice", false) // browser closed, known task continues
	if r := byokRequest(video, "GET", "/api/video/jobs/job-a/file", "", first); r.Code != 401 {
		t.Fatal("revoked session still reads", r.Code)
	}
	login := accountRequest(http.HandlerFunc(a.auth), "POST", "/api/auth/login", `{"email":"alice@example.test","password":"long-test-password"}`)
	for _, c := range login.Result().Cookies() {
		if c.Name == accountCookie {
			first = c
		}
	}
	if r := byokRequest(video, "GET", "/api/video/jobs/job-a/file", "", first); r.Code != 200 || r.Body.String() != "0000ftypisomVIDEO" {
		t.Fatal(r.Code, r.Body.String())
	}
	if r := byokRequest(settings, "DELETE", "/api/account/openrouter", "{}", first); r.Code != 200 {
		t.Fatal(r.Code, r.Body.String())
	}
	if r := byokRequest(video, "GET", "/api/video/jobs/job-a/file", "", first); r.Code != 200 {
		t.Fatal("local result lost on delete", r.Code)
	}
	if r := byokRequest(video, "GET", "/api/video/jobs/job-a/file", "", second); r.Code != 404 {
		t.Fatal(r.Code)
	}
}
func TestBYOKTimeoutNoNewSubmitAndDisabledVault(t *testing.T) {
	m, a, _ := fixtureBYOK(t)
	first := registerTest(t, a, "Alice", "a@example.test")
	posts := 0
	m.newClient = func(key, version string) (*happywan.Client, error) {
		return happywan.NewAccountOpenRouter(key, version, byokTransport(func(r *http.Request) (*http.Response, error) {
			switch r.URL.Path {
			case "/api/v1/key":
				return mockReply(200, `{"data":{"usage":0}}`), nil
			case "/api/v1/videos/models":
				return mockReply(200, byokCatalog), nil
			case "/api/v1/videos":
				posts++
				return nil, errors.New("timeout")
			default:
				t.Fatal(r.URL.Path)
				return nil, nil
			}
		}))
	}
	s := http.HandlerFunc(m.settings)
	v := http.HandlerFunc(m.video)
	if r := byokRequest(s, "POST", "/api/account/openrouter", `{"api_key":"`+keyA+`"}`, first); r.Code != 200 {
		t.Fatal(r.Code)
	}
	payload := `{"provider":"openrouter","model":"x-ai/grok-imagine-video-1.5-lite","prompt":"scene","ratio":"9:16","resolution":"720p","duration":5,"audio":true,"confirmed_micro_usd":150000,"id":"job-1"}`
	if r := byokRequest(v, "POST", "/api/video/jobs", payload, first); r.Code != 409 || posts != 1 {
		t.Fatal(r.Code, posts)
	}
	if r := byokRequest(v, "POST", "/api/video/jobs", strings.Replace(payload, "job-1", "job-2", 1), first); r.Code != 409 || posts != 1 {
		t.Fatal("ambiguous request duplicated", r.Code, posts)
	}
	if r := byokRequest(s, "POST", "/api/account/openrouter", `{"api_key":"`+keyB+`"}`, first); r.Code != 409 {
		t.Fatal("ambiguous key rotated", r.Code)
	}
	m.vault = nil
	if r := byokRequest(v, "POST", "/api/video/jobs", payload, first); r.Code != 503 || posts != 1 {
		t.Fatal("disabled vault paid call", r.Code, posts)
	}
}
func TestBYOKDefiniteRejectionAllowsRotation(t *testing.T) {
	m, a, _ := fixtureBYOK(t)
	first := registerTest(t, a, "Alice", "a@example.test")
	m.newClient = func(key, version string) (*happywan.Client, error) {
		return happywan.NewAccountOpenRouter(key, version, byokTransport(func(r *http.Request) (*http.Response, error) {
			switch r.URL.Path {
			case "/api/v1/key":
				return mockReply(200, `{"data":{"usage":0}}`), nil
			case "/api/v1/videos/models":
				return mockReply(200, byokCatalog), nil
			case "/api/v1/videos":
				return mockReply(401, ""), nil
			default:
				t.Fatal(r.URL.Path)
				return nil, nil
			}
		}))
	}
	s := http.HandlerFunc(m.settings)
	v := http.HandlerFunc(m.video)
	if r := byokRequest(s, "POST", "/api/account/openrouter", `{"api_key":"`+keyA+`"}`, first); r.Code != 200 {
		t.Fatal(r.Code)
	}
	payload := `{"provider":"openrouter","model":"x-ai/grok-imagine-video-1.5-lite","prompt":"scene","ratio":"9:16","resolution":"720p","duration":5,"audio":true,"confirmed_micro_usd":150000,"id":"job-1"}`
	if r := byokRequest(v, "POST", "/api/video/jobs", payload, first); r.Code != 400 || !strings.Contains(r.Body.String(), `"status":"failed"`) {
		t.Fatal(r.Code, r.Body.String())
	}
	if r := byokRequest(s, "POST", "/api/account/openrouter", `{"api_key":"`+keyB+`"}`, first); r.Code != 200 {
		t.Fatal("definite rejection blocks key rotation", r.Code)
	}
}

func TestBYOKDailyBudgetConfig(t *testing.T) {
	t.Setenv("FRAMEFLOW_BYOK_ENABLE", "1")
	t.Setenv("FRAMEFLOW_BYOK_MASTER_KEY", base64.StdEncoding.EncodeToString(make([]byte, 32)))
	for _, raw := range []string{"", "0", "-1", "unknown", "9223372036854775808", "1000000", "unlimited"} {
		t.Setenv("FRAMEFLOW_BYOK_DAILY_LIMIT_MICROUSD", raw)
		m := configuredBYOK(&accountsAPI{}, nil)
		flow := m.flow("test")
		if m.enabled() != (raw == "1000000" || raw == "unlimited") || flow.UnlimitedDailyBudget != (raw == "unlimited") || (raw == "1000000" && flow.DailyLimitMicroUSD != 1000000) {
			t.Fatalf("unexpected budget for %q", raw)
		}
	}
}
