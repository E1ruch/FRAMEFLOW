package main

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"frameflow/internal/happywan"
	"frameflow/internal/studio"
	"github.com/jackc/pgx/v5"
)

func TestBYOKPostgresRedis(t *testing.T) {
	if os.Getenv("FRAMEFLOW_BYOK_INTEGRATION") != "1" {
		t.Skip("requires isolated PostgreSQL and Redis")
	}
	ctx := context.Background()
	dir := t.TempDir()
	db := &studio.Store{Dir: dir}
	if e := db.ConnectAccounts(ctx, "byok-test:"+rand.Text()+":"); e != nil {
		t.Fatal(e)
	}
	defer db.Cluster.Close()
	a := newAccounts(db, redisAccountSessions{r: db.Cluster.Sessions, prefix: db.Cluster.Prefix + "auth:"}, 3000, 8091, false)
	vault, e := newKeyVault(base64.StdEncoding.EncodeToString(make([]byte, 32)))
	if e != nil {
		t.Fatal(e)
	}
	m := newBYOK(a, db, dir, vault, 1000000)
	m.newClient = func(key, version string) (*happywan.Client, error) {
		return happywan.NewAccountOpenRouter(key, version, byokTransport(func(r *http.Request) (*http.Response, error) {
			if r.URL.String() != "https://openrouter.ai/api/v1/key" {
				t.Fatal("unexpected external call", r.URL.String())
			}
			return mockReply(200, `{"data":{"usage":1,"limit":5,"limit_remaining":4}}`), nil
		}))
	}
	alice := registerTest(t, a, "Alice", "alice@example.test")
	bob := registerTest(t, a, "Bob", "bob@example.test")
	getID := func(c *http.Cookie) string {
		r := httptest.NewRequest("GET", "http://127.0.0.1:8091/api/auth/session", nil)
		r.AddCookie(c)
		u, _, e := a.identity(r)
		if e != nil {
			t.Fatal(e)
		}
		return u.ID
	}
	aid, bid := getID(alice), getID(bob)
	settings := http.HandlerFunc(m.settings)
	if r := byokRequest(settings, "POST", "/api/account/openrouter", `{"api_key":"`+keyA+`"}`, alice); r.Code != 200 {
		t.Fatal(r.Code, r.Body.String())
	}
	if r := byokRequest(settings, "POST", "/api/account/openrouter", `{"api_key":"`+keyB+`"}`, bob); r.Code != 200 {
		t.Fatal(r.Code, r.Body.String())
	}
	for _, item := range []struct{ id, key string }{{aid, keyA}, {bid, keyB}} {
		row, e := db.ProviderKey(ctx, item.id)
		if e != nil || strings.Contains(string(row.Ciphertext), item.key) {
			t.Fatal("plaintext or missing encrypted key", e)
		}
		plain, e := vault.open(row)
		if e != nil || plain != item.key {
			t.Fatal("incorrect account key")
		}
	}
	if r := byokRequest(settings, "DELETE", "/api/account/openrouter", "{}", alice); r.Code != 200 {
		t.Fatal(r.Code, r.Body.String())
	}
	if _, e := db.ProviderKey(ctx, aid); e != pgx.ErrNoRows {
		t.Fatal("deleted key remains", e)
	}
	if row, e := db.ProviderKey(ctx, bid); e != nil || row.AccountID != bid {
		t.Fatal("deleted foreign key", e)
	}
}
