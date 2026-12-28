package main

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"frameflow/internal/studio"
	"github.com/go-chi/chi/v5"
	"github.com/redis/go-redis/v9"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"
)

func number(key string) int {
	n, e := strconv.Atoi(os.Getenv(key))
	if e != nil || n < 1 {
		log.Fatal(key)
	}
	return n
}
func main() {
	legacy := os.Getenv("FRAMEFLOW_LEGACY_DEMO") == "1" || os.Getenv("FRAMEFLOW_SMOKE") == "1"
	mode := os.Getenv("FRAMEFLOW_MODE")
	if mode != "demo" && mode != "account" {
		log.Fatal("Configure Frameflow mode")
	}
	db := &studio.Store{Dir: os.Getenv("DATA_DIR")}
	if legacy {
		if os.Getenv("DEMO_CODE") == "" {
			log.Fatal("Configure demo environment")
		}
		db.Balance = number("DEMO_BALANCE")
		db.Delay = time.Duration(number("DEMO_DELAY_MS")) * time.Millisecond
	}
	if err := os.MkdirAll(db.Dir, 0700); err != nil {
		log.Fatal(err)
	}
	users := []string{os.Getenv("DEMO_USER"), os.Getenv("DEMO_SECOND_USER")}
	if os.Getenv("STORAGE") != "postgres" {
		log.Fatal("STORAGE=postgres required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
	prefix := "account:"
	if legacy {
		prefix = "demo:"
	}
	if os.Getenv("FRAMEFLOW_SMOKE") == "1" {
		prefix = "smoke:" + os.Getenv("SMOKE_ID") + ":"
	}
	var connectErr error
	if legacy {
		connectErr = db.Connect(ctx, prefix)
	} else {
		connectErr = db.ConnectAccounts(ctx, prefix)
	}
	if connectErr != nil {
		log.Fatal(connectErr)
	}
	cancel()
	defer db.Cluster.Close()
	if len(os.Args) == 2 && os.Args[1] == "worker" {
		stop, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
		defer cancel()
		log.Print("Frameflow: Redis generation worker started")
		if legacy {
			db.Cluster.Work(stop)
		} else {
			<-stop.Done()
		}
		return
	}
	sessions := db.Cluster.Sessions
	sessionKey := func(sid string) string { return "frameflow:" + prefix + "session:" + sid }
	apiPort := number("API_PORT")
	happy := happywanWeb(apiPort)
	router := chi.NewRouter()
	accounts := newAccounts(db, redisAccountSessions{r: db.Cluster.Sessions, prefix: "frameflow:" + prefix + "auth:"}, configuredWebPort(), apiPort, legacy)
	router.Handle("/api/auth/*", http.HandlerFunc(accounts.auth))
	byok := configuredBYOK(accounts, db)
	router.Handle("/api/account/openrouter", http.HandlerFunc(byok.settings))
	router.Handle("/api/speech/*", http.HandlerFunc(byok.speech))
	router.Handle("/api/video/*", http.HandlerFunc(byok.video))
	router.Handle("/api/happywan", accounts.owner(happy))
	router.Handle("/api/happywan/*", accounts.owner(happy))
	router.Get("/api/health", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if db.Cluster.Check(ctx) != nil || (legacy && !db.Cluster.WorkerReady(ctx)) {
			http.Error(w, "Unavailable", 503)
			return
		}
		fmt.Fprint(w, "ok")
	})
	if !legacy {
		router.Handle("/api/*", http.HandlerFunc(accounts.studio))
	} else {
		router.Get("/api/sample/{n}", func(w http.ResponseWriter, r *http.Request) {
			n, err := strconv.Atoi(chi.URLParam(r, "n"))
			if err != nil || n < 1 || n > 8 {
				http.NotFound(w, r)
				return
			}
			http.ServeFile(w, r, fmt.Sprintf("fixtures/%d.jpg", n))
		})
		router.HandleFunc("/api/*", func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "private, no-store")
			if r.Method != "GET" && (r.Method != "POST" || r.Header.Get("X-Frameflow") != "demo") {
				http.Error(w, "Forbidden", 403)
				return
			}
			r.Body = http.MaxBytesReader(w, r.Body, 64000)
			cookie, _ := r.Cookie("ff_session")
			sid := ""
			if cookie != nil {
				sid = cookie.Value
			}
			ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
			defer cancel()
			uid, err := sessions.Get(ctx, sessionKey(sid)).Int()
			if err != nil && !errors.Is(err, redis.Nil) {
				http.Error(w, "Session unavailable", 503)
				return
			}
			ok := err == nil && uid >= 0 && uid < len(users)
			path := r.URL.Path
			if path == "/api/login" && r.Method == "POST" {
				var a struct{ Email, Code string }
				if json.NewDecoder(r.Body).Decode(&a) != nil || a.Code != os.Getenv("DEMO_CODE") || (a.Email != users[0] && a.Email != users[1]) {
					http.Error(w, "Проверьте почту и тестовый код", 401)
					return
				}

				ok = false
				uid = 0
				if a.Email == users[1] {
					uid = 1
				}
			} else if !ok {
				if path != "/api/state" || r.Method != "GET" {
					http.Error(w, "Обновите страницу для входа", 401)
					return
				}
				uid = 0
			}
			if !ok {
				old := sid
				sid = rand.Text()
				_, err = sessions.TxPipelined(ctx, func(pipe redis.Pipeliner) error {
					if old != "" {
						pipe.Del(ctx, sessionKey(old))
					}
					pipe.Set(ctx, sessionKey(sid), uid, 24*time.Hour)
					return nil
				})
				if err != nil {
					http.Error(w, "Session unavailable", 503)
					return
				}
				http.SetCookie(w, &http.Cookie{Name: "ff_session", Value: sid, Path: "/api", HttpOnly: true, SameSite: http.SameSiteStrictMode})
			}
			var cmd *studio.Command
			if path == "/api/command" && r.Method == "POST" {
				cmd = new(studio.Command)
				if json.NewDecoder(r.Body).Decode(cmd) != nil {
					http.Error(w, "Неверная команда", 400)
					return
				}
			} else if path != "/api/state" && path != "/api/login" && !strings.HasPrefix(path, "/api/file/") {
				http.NotFound(w, r)
				return
			}
			s, id, err := db.Do(strconv.Itoa(uid), r.Header.Get("Idempotency-Key"), cmd)
			if err != nil {
				http.Error(w, err.Error(), 409)
				return
			}
			if strings.HasPrefix(path, "/api/file/") {
				for _, p := range s.Projects {
					for j, e := range p.Episodes {
						for k, h := range e.Shots {
							for i, t := range h.Takes {
								if t.ID == strings.TrimPrefix(path, "/api/file/") && t.Due == 0 && !t.Failed {
									if r.URL.Query().Has("download") {
										w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=E%02d-K%03d-V%02d-%s%s", j+1, k+1, i+1, t.ID[:6], filepath.Ext(t.File)))
									}
									path := filepath.Join("fixtures", t.File)
									if _, ok := studio.ImageRatios[t.Input.Format]; ok && strings.HasSuffix(t.File, ".jpg") {
										serveImage(w, r, path, t.Input.Format)
									} else {
										http.ServeFile(w, r, path)
									}
									return
								}
							}
						}
					}
				}
				http.NotFound(w, r)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]any{"State": s, "ID": id, "Models": studio.Models, "User": users[uid], "Users": users})
		})
	}
	addr := fmt.Sprintf("127.0.0.1:%d", apiPort)
	log.Printf("Frameflow local %s", addr)
	server := &http.Server{Addr: addr, Handler: router, ReadHeaderTimeout: 5 * time.Second}
	stop, unsubscribe := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer unsubscribe()
	go happy.Run(stop)
	go byok.Run(stop)
	done := make(chan struct{})
	go func() {
		<-stop.Done()
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		server.Shutdown(ctx)
		if strings.HasPrefix(prefix, "smoke:") {
			if _, err := db.Cluster.Pool.Exec(ctx, "DELETE FROM studio.profiles WHERE id IN ($1,$2)", prefix+"0", prefix+"1"); err != nil {
				log.Print(err)
			}
		}
		close(done)
	}()
	if err := server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
	<-done
}
