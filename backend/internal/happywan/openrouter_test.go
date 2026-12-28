package happywan

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"
)

const routerCatalogFixture = `{"data":[{"id":"x-ai/grok-imagine-video-1.5-lite","name":"Grok Lite","supported_durations":[1,5,10],"supported_resolutions":["720p"],"supported_aspect_ratios":["9:16","16:9"],"supported_frame_images":["first_frame"],"generate_audio":true,"output_modalities":[{"supported_parameters":{"generate_audio":{"type":"boolean"}}}],"pricing_skus":{"cents_per_image_input":"1","cents_per_video_output_second_720p":"3","minimum_cents_per_generation":"10"}},{"id":"bytedance/seedance-2.6-flash","name":"Seedance Flash","supported_durations":[-1,5],"supported_resolutions":["720p"],"supported_aspect_ratios":["9:16"],"supported_sizes":["720x1280"],"supported_frame_images":["first_frame","last_frame"],"generate_audio":true,"pricing_skus":{"video_tokens":"0.0000047","video_tokens_with_video_input":"0.0000028"}}]}`

func routerFixture(t *testing.T) (*Workflow, *time.Time) {
	w, now := fixture(t)
	c, e := NewOpenRouter("https://openrouter.ai", "key-test")
	if e != nil {
		t.Fatal(e)
	}
	w.Client = c
	w.DailyLimitMicroUSD = 1000000
	return w, now
}
func routerReq() Request {
	r := NewRequest("scene", "9:16", "720p", 5, true, nil)
	r.Model = "x-ai/grok-imagine-video-1.5-lite"
	return r
}
func TestOpenRouterCatalogAndPrice(t *testing.T) {
	w, _ := routerFixture(t)
	w.Client.api.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		if r.Method != "GET" || r.URL.Path != "/api/v1/videos/models" {
			t.Fatal("unexpected request")
		}
		return response(200, routerCatalogFixture), nil
	})
	ctx := context.Background()
	models, e := w.Client.Models(ctx)
	if e != nil || len(models) != 2 || !models[0].PricingAvailable || !models[1].PricingAvailable || len(models[1].Durations) != 1 {
		t.Fatal(models, e)
	}
	r := routerReq()
	r.Input.Media = []Media{{"first_frame", "https://example.test/frame.png"}}
	if cost, e := w.Client.quote(ctx, r); e != nil || cost != 160000 {
		t.Fatal(cost, e)
	}
	r.Input.Media = append(r.Input.Media, Media{"reference_video", "https://example.test/video.mp4"})
	if _, e := w.Client.quote(ctx, r); e == nil {
		t.Fatal("unexpected video accepted")
	}
	r = routerReq()
	r.Model = "bytedance/seedance-2.6-flash"
	if cost, e := w.Client.quote(ctx, r); e != nil || cost != 507600 {
		t.Fatal(cost, e)
	}
	r.Parameters.Duration = -1
	if _, e := w.Client.quote(ctx, r); e == nil {
		t.Fatal("auto duration accepted")
	}
}
func TestOpenRouterIdempotentRecoveryAndDownload(t *testing.T) {
	w, now := routerFixture(t)
	ctx := context.Background()
	posts, polls, downloads := 0, 0, 0
	w.Client.api.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		if r.URL.Host != "openrouter.ai" || r.Header.Get("Authorization") != "Bearer key-test" {
			t.Fatal("bad provider routing")
		}
		switch r.URL.Path {
		case "/api/v1/videos/models":
			return response(200, routerCatalogFixture), nil
		case "/api/v1/videos":
			posts++
			if r.Header.Get("Idempotency-Key") != "job-1" || r.GetBody != nil {
				t.Fatal("missing durable idempotency")
			}
			if posts == 1 {
				return nil, errors.New("timeout")
			}
			return response(202, `{"id":"provider-id","generation_id":"gen-1","status":"pending","polling_url":"https://openrouter.ai/api/v1/videos/provider-id"}`), nil
		case "/api/v1/videos/provider-id":
			polls++
			return response(200, `{"id":"provider-id","status":"completed","unsigned_urls":["https://openrouter.ai/api/v1/videos/provider-id/content?index=0"],"urls":["https://storage.example.test/signed"],"usage":{"cost":0.2}}`), nil
		default:
			t.Fatal("unexpected endpoint", r.URL.Path)
			return nil, nil
		}
	})
	w.Client.media.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		downloads++
		if r.URL.Host != "openrouter.ai" || r.Header.Get("Authorization") != "Bearer key-test" {
			t.Fatal("key leaked")
		}
		return response(200, "0000ftypisomVIDEO"), nil
	})
	r := routerReq()
	if j, e := w.Submit(ctx, "job-1", r, 150000); e == nil || j.Status != "unknown" || posts != 1 {
		t.Fatal(j, e, posts)
	}
	if _, e := w.Submit(ctx, "different", r, 150000); e == nil || posts != 1 {
		t.Fatal(e, posts)
	}
	if j, e := w.Submit(ctx, "job-1", r, 150000); e != nil || j.TaskID != "provider-id" || j.GenerationID != "gen-1" || posts != 2 {
		t.Fatal(j, e, posts)
	}
	if j, e := w.Submit(ctx, "job-1", r, 150000); e != nil || j.TaskID != "provider-id" || posts != 2 {
		t.Fatal(j, e, posts)
	}
	*now = now.Add(15 * time.Second)
	if j, e := w.Advance(ctx, "job-1"); e != nil || j.Status != "succeeded" || j.ActualCost == nil || *j.ActualCost != 0.2 || downloads != 1 || polls != 1 {
		t.Fatal(j, e, downloads)
	}
	if e := w.Client.Download(ctx, "https://attacker.test/video.mp4", new(strings.Builder)); e == nil || downloads != 1 {
		t.Fatal("foreign download accepted", e)
	}
}
func TestOpenRouterExpiredRetryAndChangedScope(t *testing.T) {
	w, now := routerFixture(t)
	ctx := context.Background()
	posts := 0
	w.Client.api.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		if r.Method == "GET" {
			return response(200, routerCatalogFixture), nil
		}
		posts++
		return response(503, ""), nil
	})
	if _, e := w.Submit(ctx, "job-1", routerReq(), 150000); e == nil {
		t.Fatal("unexpected success")
	}
	w.Client.key = "different"
	if _, e := w.Submit(ctx, "job-1", routerReq(), 150000); e != nil || posts != 1 {
		t.Fatal("changed key retried", posts, e)
	}
	w.Client.key = "key-test"
	*now = now.Add(24 * time.Hour)
	if _, e := w.Submit(ctx, "job-1", routerReq(), 150000); e != nil || posts != 1 {
		t.Fatal("expired idempotency replay", posts, e)
	}
}

func TestShotSubmitNeverRepostsOnTimeout(t *testing.T) {
	w, _ := routerFixture(t)
	ctx := context.Background()
	posts := 0
	w.Client.api.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		if r.Method == "GET" {
			return response(200, routerCatalogFixture), nil
		}
		posts++
		j, e := w.Inspect("local")
		if e != nil || j.ShotID != "owned" || j.Status != "sending" {
			t.Fatal("missing durable shot binding", j, e)
		}
		return nil, errors.New("timeout")
	})
	w.BindShot = func(_ context.Context, shot, id string, _ Request, save func() error) error {
		if shot != "owned" {
			return errors.New("unknown shot")
		}
		return save()
	}
	if _, e := w.submit(ctx, "local", routerReq(), 150000, "foreign"); e == nil || posts != 0 {
		t.Fatal("foreign shot reached provider")
	}
	if j, e := w.submit(ctx, "local", routerReq(), 150000, "owned"); e == nil || j.Status != "unknown" || posts != 1 {
		t.Fatal(j, e)
	}
	if j, e := w.submit(ctx, "local", routerReq(), 150000, "owned"); e != nil || j.Status != "unknown" || posts != 1 {
		t.Fatal(j, e)
	}
	if _, e := w.submit(ctx, "local", routerReq(), 150000, "other"); e == nil || posts != 1 {
		t.Fatal("reassigned receipt")
	}
}

func TestUnlimitedDailyBudgetKeepsSubmissionGuards(t *testing.T) {
	w, now := routerFixture(t)
	actual := 0.97
	j := Job{ID: "previous", Created: *now, Provider: "openrouter", Endpoint: w.Client.endpoint, RequestHash: "test", Status: "succeeded", EstimatedMicroUSD: 970000, ActualCost: &actual}
	if err := w.save(j); err != nil {
		t.Fatal(err)
	}
	posts := 0
	w.Client.api.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		if r.Method == "GET" {
			return response(200, routerCatalogFixture), nil
		}
		posts++
		return nil, errors.New("timeout")
	})
	submit := func(id string, cost int64) error {
		_, err := w.Submit(context.Background(), id, routerReq(), cost)
		return err
	}
	if submit("scene", 150000) == nil || posts != 0 {
		t.Fatal("daily cap ignored")
	}
	w.UnlimitedDailyBudget = true
	w.DailyLimitMicroUSD = 0
	if submit("scene", 1) == nil || posts != 0 {
		t.Fatal("wrong price accepted")
	}
	if submit("scene", 150000) == nil || posts != 1 {
		t.Fatal("expected one timed out submission", posts)
	}
	if submit("next", 150000) == nil || posts != 1 {
		t.Fatal("unresolved submission ignored")
	}
}
