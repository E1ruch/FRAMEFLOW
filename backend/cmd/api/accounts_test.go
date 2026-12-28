package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"frameflow/internal/happywan"
	"frameflow/internal/studio"
	"github.com/jackc/pgx/v5"
	"github.com/redis/go-redis/v9"
)

type fakeAccounts struct {
	byID  map[string]studio.Account
	store *studio.Store
}

func (f *fakeAccounts) CreateAccount(_ context.Context, name, key, email, hash string) (studio.Account, error) {
	for _, a := range f.byID {
		if strings.ToLower(a.Username) == key || a.Email == email {
			return studio.Account{}, studio.ErrDuplicateAccount
		}
	}
	a := studio.Account{ID: key, Username: name, Email: email, PasswordHash: hash}
	f.byID[a.ID] = a
	return a, nil
}
func (f *fakeAccounts) AccountByID(_ context.Context, id string) (studio.Account, error) {
	if a, ok := f.byID[id]; ok {
		return a, nil
	}
	return studio.Account{}, pgx.ErrNoRows
}
func (f *fakeAccounts) AccountByEmail(_ context.Context, email string) (studio.Account, error) {
	for _, a := range f.byID {
		if a.Email == email {
			return a, nil
		}
	}
	return studio.Account{}, pgx.ErrNoRows
}
func (f *fakeAccounts) Do(user, key string, c *studio.Command) (*studio.State, string, error) {
	return f.store.Do(user, key, c)
}

type fakeSessions map[string]string

func (s fakeSessions) Get(_ context.Context, token string) (string, error) {
	if id, ok := s[token]; ok {
		return id, nil
	}
	return "", redis.Nil
}
func (s fakeSessions) Rotate(_ context.Context, old, next, id string) error {
	delete(s, old)
	s[next] = id
	return nil
}
func (s fakeSessions) Delete(_ context.Context, token string) error { delete(s, token); return nil }
func fixtureAccounts(t *testing.T) (*accountsAPI, *fakeAccounts) {
	f := &fakeAccounts{byID: map[string]studio.Account{}, store: &studio.Store{Dir: t.TempDir(), Balance: 0}}
	return newAccounts(f, fakeSessions{}, 3000, 8091, false), f
}
func accountRequest(h http.Handler, method, path, body string, cookies ...*http.Cookie) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, "http://127.0.0.1:8091"+path, strings.NewReader(body))
	r.Header.Set("X-Forwarded-Host", "localhost:3000")
	r.Header.Set("X-Forwarded-Proto", "http")
	r.Header.Set("Sec-Fetch-Site", "same-origin")
	if method == "POST" {
		r.Header.Set("Origin", "http://localhost:3000")
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("X-Frameflow", "account")
		r.Header.Set("X-Frameflow-HappyWan", "1")
		r.Header.Set("Idempotency-Key", "request-key-1")
	}
	for _, c := range cookies {
		r.AddCookie(c)
	}
	out := httptest.NewRecorder()
	h.ServeHTTP(out, r)
	return out
}
func registerTest(t *testing.T, a *accountsAPI, name, email string) *http.Cookie {
	t.Helper()
	r := accountRequest(http.HandlerFunc(a.auth), "POST", "/api/auth/register", `{"username":"`+name+`","email":"`+email+`","password":"long-test-password"}`)
	if r.Code != 200 {
		t.Fatal(r.Code, r.Body.String())
	}
	if strings.Contains(r.Body.String(), "password") || strings.Contains(r.Body.String(), "argon2") {
		t.Fatal("secret leaked")
	}
	for _, c := range r.Result().Cookies() {
		if c.Name == accountCookie {
			if !c.HttpOnly || c.SameSite != http.SameSiteStrictMode || c.Path != "/api" {
				t.Fatal("insecure cookie")
			}
			return c
		}
	}
	t.Fatal("missing account cookie")
	return nil
}
func TestAccountRegistrationAndOwnership(t *testing.T) {
	a, f := fixtureAccounts(t)
	auth := http.HandlerFunc(a.auth)
	studioHandler := http.HandlerFunc(a.studio)
	if r := accountRequest(studioHandler, "GET", "/api/state", "", &http.Cookie{Name: "ff_session", Value: "demo"}); r.Code != 401 {
		t.Fatal("demo access", r.Code)
	}
	first := registerTest(t, a, "  Alice  ", " Alice@Example.Test ")
	if !strings.HasPrefix(f.byID["alice"].PasswordHash, "$argon2id$") || f.byID["alice"].Email != "alice@example.test" {
		t.Fatal("bad normalization/hash")
	}
	if r := accountRequest(studioHandler, "GET", "/api/state", "", first); r.Code != 200 || !strings.Contains(r.Body.String(), `"Models":[]`) {
		t.Fatal(r.Code, r.Body.String())
	}
	r := accountRequest(studioHandler, "POST", "/api/command", `{"Action":"project","Name":"Private A"}`, first)
	if r.Code != 200 {
		t.Fatal(r.Code, r.Body.String())
	}
	var reply struct{ State studio.State }
	if e := json.Unmarshal(r.Body.Bytes(), &reply); e != nil || len(reply.State.Projects) != 1 {
		t.Fatal(e)
	}
	project := reply.State.Projects[0].ID
	second := registerTest(t, a, "Bob", "bob@example.test")
	if r = accountRequest(studioHandler, "GET", "/api/state", "", second); r.Code != 200 || strings.Contains(r.Body.String(), "Private A") {
		t.Fatal("cross-account leak", r.Code, r.Body.String())
	}
	if r = accountRequest(studioHandler, "POST", "/api/command", `{"Action":"episode","Parent":"`+project+`","Name":"Other"}`, second); r.Code != 409 {
		t.Fatal("cross-account write", r.Code, r.Body.String())
	}
	if r = accountRequest(studioHandler, "POST", "/api/command", `{"Action":"deleteProject","Parent":"`+project+`"}`, second); r.Code != 409 {
		t.Fatal("cross-account deletion", r.Code, r.Body.String())
	}
	if r = accountRequest(studioHandler, "GET", "/api/state", "", first); r.Code != 200 || !strings.Contains(r.Body.String(), "Private A") {
		t.Fatal("owner lost project", r.Code)
	}
	if r = accountRequest(studioHandler, "POST", "/api/command", `{"Action":"run"}`, first); r.Code != 403 {
		t.Fatal("fake generation enabled", r.Code)
	}
	if r = accountRequest(studioHandler, "GET", "/api/file/anything", "", first); r.Code != 404 {
		t.Fatal(r.Code)
	}
	if r = accountRequest(auth, "POST", "/api/auth/logout", "{}", first); r.Code != 200 {
		t.Fatal(r.Code)
	}
	if r = accountRequest(studioHandler, "GET", "/api/state", "", first); r.Code != 401 {
		t.Fatal("logout not revoked", r.Code)
	}
	r = accountRequest(auth, "POST", "/api/auth/login", `{"email":"ALICE@example.test","password":"wrong-password-long"}`)
	if r.Code != 401 {
		t.Fatal(r.Code)
	}
	r = accountRequest(auth, "POST", "/api/auth/login", `{"email":"ALICE@example.test","password":"long-test-password"}`)
	if r.Code != 200 {
		t.Fatal(r.Code, r.Body.String())
	}
}
func TestOwnerScopeCannotCrossAccount(t *testing.T) {
	a, _ := fixtureAccounts(t)
	first := registerTest(t, a, "Alice", "a@example.test")
	second := registerTest(t, a, "Bob", "b@example.test")
	client, e := happywan.NewOpenRouter("https://openrouter.ai", "test-mock-key")
	if e != nil {
		t.Fatal(e)
	}
	dir := t.TempDir()
	if e := os.Chmod(dir, 0700); e != nil {
		t.Fatal(e)
	}
	w, e := happywan.NewWeb(&happywan.Workflow{Client: client, Dir: dir, DailyLimitMicroUSD: 100000}, "owner-password-long", 3000, 8091)
	if e != nil {
		t.Fatal(e)
	}
	owner := a.owner(w)
	login := accountRequest(owner, "POST", "/api/happywan/login", `{"password":"owner-password-long"}`, first)
	if login.Code != 200 {
		t.Fatal(login.Code, login.Body.String())
	}
	ownerCookie := login.Result().Cookies()[0]
	if r := accountRequest(owner, "GET", "/api/happywan/jobs", "", first, ownerCookie); r.Code != 200 {
		t.Fatal(r.Code, r.Body.String())
	}
	if r := accountRequest(http.HandlerFunc(a.auth), "POST", "/api/auth/logout", "{}", first); r.Code != 200 {
		t.Fatal(r.Code)
	}
	if r := accountRequest(owner, "GET", "/api/happywan/jobs", "", first, ownerCookie); r.Code != 401 {
		t.Fatal("logged-out owner retained access", r.Code)
	}
	if r := accountRequest(owner, "GET", "/api/happywan/jobs", "", second, ownerCookie); r.Code != 401 {
		t.Fatal("owner permission crossed accounts", r.Code)
	}
}
func TestAccountCSRFAndLegacy(t *testing.T) {
	a, _ := fixtureAccounts(t)
	r := httptest.NewRequest("POST", "http://127.0.0.1:8091/api/auth/register", strings.NewReader("{}"))
	r.Header.Set("Origin", "http://evil.example")
	r.Header.Set("X-Frameflow", "account")
	r.Header.Set("Content-Type", "application/json")
	out := httptest.NewRecorder()
	a.auth(out, r)
	if out.Code != 403 {
		t.Fatal(out.Code)
	}
	a.legacy = true
	out = accountRequest(http.HandlerFunc(a.auth), "GET", "/api/auth/session", "")
	if out.Code != 200 || !strings.Contains(out.Body.String(), `"mode":"legacy"`) {
		t.Fatal(out.Code, out.Body.String())
	}
}
