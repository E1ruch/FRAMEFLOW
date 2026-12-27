package happywan

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
)

type roundTrip func(*http.Request) (*http.Response, error)

func (f roundTrip) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func response(code int, body string) *http.Response {
	return &http.Response{StatusCode: code, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(body)), ContentLength: int64(len(body))}
}
func client(t *testing.T) *Client {
	t.Helper()
	c, e := NewClient("workspace-test", "eu-central-1", "test-secret")
	if e != nil {
		t.Fatal(e)
	}
	return c
}
func req() Request { return NewRequest("scene", "9:16", "720P", 5, true, nil) }
func TestQuote(t *testing.T) {
	c, e := Quote("eu-central-1", req())
	if c != 412565 || e != nil {
		t.Fatalf("%d %v", c, e)
	}
	c, e = Quote("ap-southeast-1", req())
	if c != 500000 || e != nil {
		t.Fatalf("%d %v", c, e)
	}
	for _, change := range []func(*Request){
		func(r *Request) { r.Parameters.Duration = 46 },
		func(r *Request) { r.Parameters.Resolution = "4K" },
		func(r *Request) { r.Input.Media = []Media{{"reference_video", "https://example.test/a.mp4"}} },
		func(r *Request) {
			r.Input.Media = []Media{{"first_frame", "https://example.test/a.png"}, {"reference_image", "https://example.test/b.png"}}
		},
		func(r *Request) { r.Input.Media = []Media{{"first_frame", "http://example.test/a.png"}} },
	} {
		r := req()
		change(&r)
		if _, e = Quote("eu-central-1", r); e == nil {
			t.Fatal("invalid request accepted")
		}
	}
}
func TestSubmitAndPollContract(t *testing.T) {
	c := client(t)
	calls := 0
	c.api.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		calls++
		if r.URL.Host != "workspace-test.eu-central-1.maas.aliyuncs.com" || r.Header.Get("Authorization") != "Bearer test-secret" {
			t.Fatal("wrong endpoint/auth")
		}
		if calls == 1 {
			if r.Method != "POST" || r.URL.Path != submitPath || r.Header.Get("X-DashScope-Async") != "enable" || r.Header.Get("Content-Type") != "application/json" || r.GetBody != nil {
				t.Fatal("wrong submit contract")
			}
			var posted Request
			if e := json.NewDecoder(r.Body).Decode(&posted); e != nil || posted.Model != "happywan" || posted.Parameters.Duration != 5 || posted.Parameters.Resolution != "720P" || !posted.Parameters.Audio || posted.Parameters.Ratio != "9:16" || posted.Parameters.OutputFormat != "mp4" {
				t.Fatalf("bad payload: %+v %v", posted, e)
			}
			return response(200, `{"output":{"task_id":"task-123","task_status":"PENDING"},"request_id":"r"}`), nil
		}
		if r.Method != "GET" || r.URL.Path != "/api/v1/tasks/task-123" {
			t.Fatal("wrong poll contract")
		}
		return response(200, `{"output":{"task_id":"task-123","task_status":"SUCCEEDED","video_url":"https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/test.mp4"},"usage":{"duration":5}}`), nil
	})
	out, e := c.Submit(context.Background(), req())
	if e != nil || out.Output.TaskID != "task-123" {
		t.Fatal(out, e)
	}
	out, e = c.Poll(context.Background(), out.Output.TaskID)
	if e != nil || out.Output.Status != "SUCCEEDED" || out.Usage.Duration != 5 {
		t.Fatal(out, e)
	}
	if calls != 2 {
		t.Fatal(calls)
	}
}
func TestNoRedirectNoSecretLeak(t *testing.T) {
	c := client(t)
	calls := 0
	c.api.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		calls++
		res := response(307, "")
		res.Header.Set("Location", "https://attacker.test")
		return res, nil
	})
	if _, e := c.Submit(context.Background(), req()); e == nil || calls != 1 {
		t.Fatal(e, calls)
	}
	c.api.Transport = roundTrip(func(r *http.Request) (*http.Response, error) { return nil, errors.New("test-secret") })
	if _, e := c.Submit(context.Background(), req()); e == nil || strings.Contains(e.Error(), "test-secret") {
		t.Fatal(e)
	}
}
func TestDownload(t *testing.T) {
	c := client(t)
	calls := 0
	c.media.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		calls++
		if r.Header.Get("Authorization") != "" {
			t.Fatal("leaked provider key")
		}
		return response(200, "0000ftypisomVIDEO"), nil
	})
	var b bytes.Buffer
	for _, unsafe := range []string{"http://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/x", "https://localhost/x", "https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com.attacker.test/x"} {
		if e := c.Download(context.Background(), unsafe, &b); e == nil || calls != 0 {
			t.Fatal(e, calls)
		}
	}
	if e := c.Download(context.Background(), "https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/test.mp4?signature=never-log", &b); e != nil || b.String() != "0000ftypisomVIDEO" {
		t.Fatal(e, b.String())
	}
	c.media.Transport = roundTrip(func(r *http.Request) (*http.Response, error) { return response(200, "<html>not a video</html>"), nil })
	if e := c.Download(context.Background(), "https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/test.mp4", &b); e == nil {
		t.Fatal("non-video accepted")
	}
}
