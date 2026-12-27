package happywan

import (
	"context"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func fixture(t *testing.T) (*Workflow, *time.Time) {
	t.Helper()
	now := time.Date(2026, 12, 27, 6, 0, 0, 0, time.UTC)
	dir := t.TempDir()
	if e := os.Chmod(dir, 0700); e != nil {
		t.Fatal(e)
	}
	w := &Workflow{Client: client(t), Dir: dir, DailyLimitMicroUSD: 500000, now: func() time.Time { return now }}
	return w, &now
}
func TestWorkflowDurableAndDailyLimit(t *testing.T) {
	ctx := context.Background()
	w, now := fixture(t)
	post, get, downloads := 0, 0, 0
	w.Client.api.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		if r.Method == "POST" {
			post++
			// Receipt is present before any paid request reaches provider.
			j, e := w.read("scene-a")
			if e != nil || j.Status != "sending" || j.EstimatedMicroUSD != 412565 {
				t.Fatal(j, e)
			}
			return response(200, `{"output":{"task_id":"task-1","task_status":"PENDING"}}`), nil
		}
		get++
		return response(200, `{"output":{"task_id":"task-1","task_status":"SUCCEEDED","video_url":"https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/result.mp4?signature=secret"},"usage":{"duration":5}}`), nil
	})
	w.Client.media.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		downloads++
		return response(200, "0000ftypisomVIDEO"), nil
	})
	if _, e := w.Submit(ctx, "scene-a", req(), 1); e == nil || post != 0 {
		t.Fatal(e, post)
	}
	j, e := w.Submit(ctx, "scene-a", req(), 412565)
	if e != nil || j.TaskID != "task-1" || post != 1 {
		t.Fatal(j, e, post)
	}
	// Recreate workflow, proving task ID survives process restart.
	w2 := &Workflow{Client: w.Client, Dir: w.Dir, DailyLimitMicroUSD: w.DailyLimitMicroUSD, now: w.now}
	j, e = w2.Submit(ctx, "scene-a", req(), 412565)
	if e != nil || j.TaskID != "task-1" || post != 1 {
		t.Fatal(j, e, post)
	}
	if _, e = w2.Submit(ctx, "scene-b", req(), 412565); e == nil || post != 1 {
		t.Fatal(e, post)
	}
	j, e = w2.Advance(ctx, "scene-a")
	if e != nil || j.Status != "succeeded" || j.Output != "scene-a.mp4" || get != 1 || downloads != 1 {
		t.Fatal(j, e, get, downloads)
	}
	f, e := os.ReadFile(filepath.Join(w.Dir, j.Output))
	if e != nil || string(f) != "0000ftypisomVIDEO" {
		t.Fatal(e)
	}
	receipt, e := os.ReadFile(w.path(j.ID))
	if e != nil || strings.Contains(string(receipt), "signature") || strings.Contains(string(receipt), "test-secret") || strings.Contains(string(receipt), "video_url") || strings.Contains(string(receipt), "\"prompt\"") {
		t.Fatal("sensitive content in receipt")
	}
	if _, e = w2.Advance(ctx, "scene-a"); e != nil || downloads != 1 || get != 1 {
		t.Fatal(e)
	}
	if _, e = w2.Submit(ctx, "scene-b", req(), 412565); e == nil || post != 1 {
		t.Fatal(e, post)
	}
	*now = now.Add(24 * time.Hour)
	// Next UTC day budget permits another job.
	w.Client.api.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		post++
		return response(200, `{"output":{"task_id":"task-2","task_status":"PENDING"}}`), nil
	})
	if j, e = w2.Submit(ctx, "scene-b", req(), 412565); e != nil || j.TaskID != "task-2" || post != 2 {
		t.Fatal(j, e, post)
	}
}
func TestAmbiguousSubmitAndCrashCannotRepost(t *testing.T) {
	ctx := context.Background()
	w, _ := fixture(t)
	calls := 0
	w.Client.api.Transport = roundTrip(func(r *http.Request) (*http.Response, error) { calls++; return nil, errors.New("connection vanished") })
	j, e := w.Submit(ctx, "ambiguous", req(), 412565)
	if e == nil || j.Status != "unknown" || calls != 1 {
		t.Fatal(j, e, calls)
	}
	if j, e = w.Submit(ctx, "ambiguous", req(), 412565); e != nil || j.Status != "unknown" || calls != 1 {
		t.Fatal(j, e, calls)
	}
	if _, e = w.Submit(ctx, "different", req(), 412565); e == nil || calls != 1 {
		t.Fatal(e, calls)
	}
	if _, e = w.Advance(ctx, "ambiguous"); e == nil || calls != 1 {
		t.Fatal(e, calls)
	}
	// Simulate process crash while status is still 'sending'.
	j.Status = "sending"
	if e = w.save(j); e != nil {
		t.Fatal(e)
	}
	if _, e = w.Submit(ctx, "another", req(), 412565); e == nil || calls != 1 {
		t.Fatal(e, calls)
	}
}
func TestPollingRecoveryWithoutNewSubmit(t *testing.T) {
	ctx := context.Background()
	w, now := fixture(t)
	posts, polls, downloads := 0, 0, 0
	w.Client.api.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		if r.Method == "POST" {
			posts++
			return response(200, `{"output":{"task_id":"known","task_status":"PENDING"}}`), nil
		}
		polls++
		if polls == 1 {
			return nil, errors.New("timeout")
		}
		return response(200, `{"output":{"task_id":"known","task_status":"SUCCEEDED","video_url":"https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/result.mp4"}}`), nil
	})
	w.Client.media.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		downloads++
		if downloads == 1 {
			return response(503, ""), nil
		}
		return response(200, "0000ftypisomVIDEO"), nil
	})
	if _, e := w.Submit(ctx, "scene", req(), 412565); e != nil {
		t.Fatal(e)
	}
	if _, e := w.Advance(ctx, "scene"); e == nil || polls != 1 {
		t.Fatal(e, polls)
	}
	if _, e := w.Advance(ctx, "scene"); e != nil || polls != 1 {
		t.Fatal(e, polls)
	}
	*now = now.Add(PollInterval)
	if j, e := w.Advance(ctx, "scene"); e == nil || j.Status != "download_pending" || downloads != 1 {
		t.Fatal(j, e, downloads)
	}
	*now = now.Add(PollInterval)
	if j, e := w.Advance(ctx, "scene"); e != nil || j.Status != "succeeded" || posts != 1 || downloads != 2 {
		t.Fatal(j, e, posts, downloads)
	}
}
