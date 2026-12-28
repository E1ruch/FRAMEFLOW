package happywan

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
)

func TestSpeechUncertainSubmission(t *testing.T) {
	for _, mode := range []string{"timeout", "partial", "rejected", "unknown-cost"} {
		t.Run(mode, func(t *testing.T) {
			posts := 0
			client, err := NewAccountOpenRouter("test-api-key", "v1", roundTrip(func(req *http.Request) (*http.Response, error) {
				if req.URL.Host != "openrouter.ai" || req.Header.Get("Authorization") != "Bearer test-api-key" {
					t.Fatal("unexpected auth")
				}
				resp := &http.Response{StatusCode: 200, Header: make(http.Header)}
				var body string
				switch req.URL.Path {
				case "/api/v1/models":
					body = `{"data":[{"id":"` + SpeechModel + `","pricing":{"prompt":"0.000001","completion":"0.00001"}}]}`
				case "/api/v1/audio/speech":
					posts++
					var p map[string]string
					if json.NewDecoder(req.Body).Decode(&p) != nil || p["input"] != "Привет" || p["voice"] != "Kore" || p["model"] != SpeechModel || !strings.Contains(p["instructions"], "Шепчи") || p["response_format"] != "wav" {
						t.Fatal(p)
					}
					switch mode {
					case "timeout":
						return nil, context.DeadlineExceeded
					case "partial":
						resp.Header.Set("Content-Type", "text/event-stream")
						body = `data: {"type":"speech.audio.delta","audio":"YQ=="}`
					case "rejected":
						resp.StatusCode = 402
					case "unknown-cost":
						resp.Header.Set("X-Generation-Id", "gen-test")
						body = "RIFF0000WAVE" + strings.Repeat("x", 50)
					}
				case "/api/v1/generation":
					body = `{"data":{"id":"gen-test","total_cost":0.001}}`
				default:
					t.Fatal(req.URL.Path)
				}
				resp.Body = io.NopCloser(strings.NewReader(body))
				return resp, nil
			}))
			if err != nil {
				t.Fatal(err)
			}
			flow := Workflow{Dir: t.TempDir() + "/private", Client: client, DailyLimitMicroUSD: 100000}
			s := SpeechRequest{ID: "tts-one", Shot: "shot", Text: "Привет", Voice: "Kore", Emotion: "whisper"}
			bind := func(save func() error) error { return save() }
			ctx := context.Background()
			if _, err = flow.Speak(ctx, s, bind); !errors.Is(err, ErrSpeechPrice) || posts != 0 {
				t.Fatal("invalid price accepted", err)
			}
			s.Confirmed, err = client.SpeechQuote(ctx, s)
			if err != nil {
				t.Fatal(err)
			}
			j, err := flow.Speak(ctx, s, bind)
			if err != nil {
				t.Fatal(err)
			}
			again, err := flow.Speak(ctx, s, bind)
			if err != nil || again.Status != j.Status || posts != 1 {
				t.Fatal(again, err, posts)
			}
			s.Text = "Другая реплика"
			if _, err = flow.Speak(ctx, s, bind); err == nil {
				t.Fatal("reused id")
			}
			if mode == "rejected" {
				if j.Status != "failed" {
					t.Fatal(j)
				}
				return
			}
			s.Text = "Привет"
			s.ID = "tts-another"
			if _, err = flow.Speak(ctx, s, bind); !errors.Is(err, ErrSpeechBudget) || posts != 1 {
				t.Fatal("duplicate charge", err)
			}
			if mode == "unknown-cost" {
				flow.ReconcileSpeech(ctx, j)
				result, err := flow.Inspect(j.ID)
				if err != nil || result.ActualCost == nil || *result.ActualCost != 0.001 {
					t.Fatal(result, err)
				}
			} else if j.Status != "unknown" {
				t.Fatal(j.Status)
			}
		})
	}
}
