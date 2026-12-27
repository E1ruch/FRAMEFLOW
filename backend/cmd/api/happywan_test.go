package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
)

func TestHappywanDefaultAndSmokeRoutes(t *testing.T) {
	for _, smoke := range []bool{false, true} {
		t.Setenv("WEB_PORT", "3000")
		t.Setenv("FRAMEFLOW_HAPPYWAN_WEB_ENABLE", "0")
		if smoke {
			t.Setenv("FRAMEFLOW_SMOKE", "1")
			t.Setenv("FRAMEFLOW_HAPPYWAN_WEB_ENABLE", "1")
			t.Setenv("HAPPYWAN_REGION", "eu-central-1")
			t.Setenv("HAPPYWAN_WORKSPACE_ID", "test-workspace")
			t.Setenv("DASHSCOPE_API_KEY", "test-key")
			t.Setenv("HAPPYWAN_OWNER_PASSWORD", "a-test-password-long")
			t.Setenv("HAPPYWAN_DAILY_LIMIT_MICROUSD", "1000000")
		}
		handler := happywanWeb(8091)
		router := chi.NewRouter()
		router.Handle("/api/happywan", handler)
		router.Handle("/api/happywan/*", handler)
		router.HandleFunc("/api/*", func(w http.ResponseWriter, r *http.Request) { w.Write([]byte("demo")) })
		out := httptest.NewRecorder()
		router.ServeHTTP(out, httptest.NewRequest("GET", "http://127.0.0.1:8091/api/happywan/config", nil))
		if out.Code != 200 || !strings.Contains(out.Body.String(), `"enabled":false`) {
			t.Fatal(out.Code, out.Body.String())
		}
		out = httptest.NewRecorder()
		router.ServeHTTP(out, httptest.NewRequest("GET", "http://127.0.0.1:8091/api/state", nil))
		if out.Code != 200 || out.Body.String() != "demo" {
			t.Fatal("demo routing broken")
		}
	}
}
