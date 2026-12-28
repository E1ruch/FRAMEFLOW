package main

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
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
	m.studio = db
	a.videoStages = m.videoStages
	posts := 0
	speechPosts := 0
	m.newClient = func(key, version string) (*happywan.Client, error) {
		return happywan.NewAccountOpenRouter(key, version, byokTransport(func(r *http.Request) (*http.Response, error) {
			switch r.URL.Path {
			case "/api/v1/models":
				return mockReply(200, `{"data":[{"id":"`+happywan.SpeechModel+`","pricing":{"prompt":"0.000001","completion":"0.000009"}}]}`), nil
			case "/api/v1/audio/speech":
				speechPosts++
				data := base64.StdEncoding.EncodeToString([]byte("RIFF0000WAVE" + strings.Repeat("x", 60)))
				resp := mockReply(200, `data: {"type":"speech.audio.delta","audio":"`+data+`"}

data: {"type":"speech.audio.done","usage":{"cost":0.002,"is_byok":false}}

`)
				resp.Header.Set("Content-Type", "text/event-stream")
				return resp, nil
			case "/api/v1/videos/models":
				return mockReply(200, byokCatalog), nil
			case "/api/v1/videos":
				posts++
				return mockReply(202, `{"id":"clip","status":"pending","polling_url":"https://openrouter.ai/api/v1/videos/clip"}`), nil
			case "/api/v1/videos/clip":
				return mockReply(200, `{"id":"clip","status":"completed","unsigned_urls":["https://openrouter.ai/api/v1/videos/clip/content?index=0"],"usage":{"cost":0.15}}`), nil
			case "/api/v1/videos/clip/content":
				return mockReply(200, "0000ftypisomVIDEO"), nil
			case "/api/v1/key":
			default:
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
	profile := "account:" + aid
	s, _, e := db.Do(profile, "project-shot-test", &studio.Command{Action: "project", Name: "Test"})
	if e != nil {
		t.Fatal(e)
	}
	shot := s.Projects[0].Episodes[0].Shots[0].ID
	video := http.HandlerFunc(m.video)
	submit := func(cookie *http.Cookie, id string) int {
		payload := `{"provider":"openrouter","model":"x-ai/grok-imagine-video-1.5-lite","prompt":"scene","ratio":"9:16","resolution":"720p","duration":5,"audio":true,"confirmed_micro_usd":150000,"id":"` + id + `","shot_id":"` + shot + `"}`
		return byokRequest(video, "POST", "/api/video/jobs", payload, cookie).Code
	}
	if submit(bob, "foreign") != 400 || posts != 0 {
		t.Fatal("foreign shot reached provider")
	}
	if submit(alice, "clip1") != 200 || submit(alice, "clip1") != 200 || posts != 1 {
		t.Fatal("submission failed or duplicated", posts)
	}
	state := func() studio.Shot {
		s, _, e := db.Do(profile, "", nil)
		if e != nil {
			t.Fatal(e)
		}
		return s.Projects[0].Episodes[0].Shots[0]
	}
	if h := state(); len(h.Takes) != 1 || h.Selected != "" || h.Takes[0].Due == 0 {
		t.Fatal(h)
	}
	m.poll(ctx, aid, false)
	if h := state(); len(h.Takes) != 1 || h.Selected != "clip1" || h.Takes[0].Due != 0 || h.Takes[0].Input.Prompt != "scene" {
		t.Fatal(h)
	}
	if submit(alice, "clip2") != 200 {
		t.Fatal("second take")
	}
	// Simulate process loss after saving the final receipt but before the SQL update.
	flow := m.flow(aid)
	flow.Client, e = m.client(ctx, aid)
	if e != nil {
		t.Fatal(e)
	}
	flow.OnTerminal = nil
	handler, e := happywan.NewAccountVideo(flow, func(*http.Request) bool { return false })
	if e != nil {
		t.Fatal(e)
	}
	handler.PollKnown(ctx, false)
	if h := state(); h.Selected != "clip1" || len(h.Takes) != 2 {
		t.Fatal(h)
	}
	if r := byokRequest(http.HandlerFunc(a.studio), "GET", "/api/state", "", alice); r.Code != 200 || !strings.Contains(r.Body.String(), `"Selected":"clip2"`) {
		t.Fatal(r.Code, r.Body.String())
	}
	if _, _, e = db.Do(profile, "select-old-take", &studio.Command{Action: "select", Parent: shot, Take: "clip1"}); e != nil {
		t.Fatal(e)
	}
	if e = db.FinishVideo(ctx, aid, shot, "clip2", true); e != nil {
		t.Fatal(e)
	}
	if h := state(); h.Selected != "clip1" || len(h.Takes) != 2 || posts != 2 {
		t.Fatal(h)
	}
	speech := http.HandlerFunc(m.speech)
	input := happywan.SpeechRequest{ID: "tts-dialogue", Shot: shot, Text: "Смотри!", Voice: "Puck", Emotion: "joy"}
	request := func(action string, cookie *http.Cookie) *httptest.ResponseRecorder {
		b, _ := json.Marshal(input)
		return byokRequest(speech, "POST", "/api/speech/"+action, string(b), cookie)
	}
	var estimate struct {
		Price int64 `json:"estimated_micro_usd"`
	}
	if r := request("quote", alice); r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &estimate) != nil || estimate.Price <= 0 {
		t.Fatal(r.Body.String())
	}
	input.Confirmed = estimate.Price
	if request("jobs", bob).Code != 409 || speechPosts != 0 {
		t.Fatal("foreign speech")
	}
	for range 2 {
		if r := request("jobs", alice); r.Code != 200 || !strings.Contains(r.Body.String(), "succeeded") {
			t.Fatal(r.Code, r.Body.String())
		}
	}
	if h := state(); len(h.Takes) != 3 || h.Selected != "clip1" || h.Takes[2].Due != 0 || h.Takes[2].File != "speech-tts-dialogue.wav" || speechPosts != 1 {
		t.Fatal(h)
	}
	if _, _, e := db.Do(profile, "bad-selection", &studio.Command{Action: "select", Parent: shot, Take: input.ID}); e == nil {
		t.Fatal("speech replaced video")
	}
	for _, c := range []*http.Cookie{alice, bob} {
		r := byokRequest(speech, "GET", "/api/speech/files/tts-dialogue", "", c)
		if (c == alice && (r.Code != 200 || r.Header().Get("Content-Type") != "audio/wav")) || (c == bob && r.Code != 404) {
			t.Fatal(r.Code)
		}
	}
	input = happywan.SpeechRequest{ID: "tts-preview", Voice: "Leda", Preview: true}
	if r := request("quote", alice); r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &estimate) != nil || estimate.Price <= 0 {
		t.Fatal(r.Body.String())
	}
	input.Confirmed = estimate.Price
	if r := request("jobs", alice); r.Code != 200 {
		t.Fatal(r.Body.String())
	}
	input.ID = "tts-another-tab"
	if r := request("jobs", alice); r.Code != 200 || !strings.Contains(r.Body.String(), `"cached":true`) || speechPosts != 2 || len(state().Takes) != 3 {
		t.Fatal(r.Body.String(), speechPosts)
	}
	if r := request("quote", bob); r.Code != 200 || strings.Contains(r.Body.String(), "cached") {
		t.Fatal("preview account leak")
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
