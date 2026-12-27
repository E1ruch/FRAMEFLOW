// Package happywan implements Alibaba Model Studio's workspace-scoped HappyWan API.
// It is deliberately not connected to the public/demo HTTP server.
package happywan

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
)

const submitPath = "/api/v1/services/aigc/video-generation/video-synthesis"
const Model = "happywan"
const PollInterval = 15 * time.Second

var label = regexp.MustCompile(`^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$`)
var taskIDPattern = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,128}$`)
var resultHost = regexp.MustCompile(`^[a-z0-9-]+\.oss-[a-z0-9-]+\.aliyuncs\.com$`)

type Media struct {
	Type string `json:"type"`
	URL  string `json:"url"`
}
type Input struct {
	Prompt string  `json:"prompt"`
	Media  []Media `json:"media,omitempty"`
}
type Parameters struct {
	Resolution   string `json:"resolution"`
	Ratio        string `json:"ratio"`
	Duration     int    `json:"duration"`
	Audio        bool   `json:"audio"`
	OutputFormat string `json:"output_format"`
}
type Request struct {
	Model      string     `json:"model"`
	Input      Input      `json:"input"`
	Parameters Parameters `json:"parameters"`
}

func NewRequest(prompt, ratio, resolution string, duration int, audio bool, media []Media) Request {
	return Request{Model, Input{strings.TrimSpace(prompt), media}, Parameters{resolution, ratio, duration, audio, "mp4"}}
}

// Quote is a conservative estimate in integer micro-US dollars, based on the
// official 2026-12-27 list prices. This slice deliberately excludes input video.
func Quote(region string, r Request) (int64, error) {
	if r.Model != Model || r.Parameters.OutputFormat != "mp4" {
		return 0, errors.New("only standard happywan MP4 is supported")
	}
	if strings.TrimSpace(r.Input.Prompt) == "" || utf8.RuneCountInString(r.Input.Prompt) > 4000 {
		return 0, errors.New("prompt must contain 1–4000 characters")
	}
	if r.Parameters.Duration < 2 || r.Parameters.Duration > 45 {
		return 0, errors.New("duration must be 2–45 seconds")
	}
	switch r.Parameters.Ratio {
	case "21:9", "16:9", "4:3", "1:1", "3:4", "9:16":
	default:
		return 0, errors.New("unsupported ratio")
	}
	if len(r.Input.Media) > 0 && strings.HasPrefix(r.Input.Media[0].URL, "data:") {
		if !validReferences(r.Input.Media, maxReferences) {
			return 0, errors.New("invalid references")
		}
	} else {
		frames, refs := map[string]bool{}, 0
		for _, m := range r.Input.Media {
			u, err := url.Parse(m.URL)
			if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || u.Port() != "" || u.Fragment != "" {
				return 0, errors.New("image URL must be HTTPS")
			}
			switch m.Type {
			case "first_frame", "last_frame":
				if frames[m.Type] {
					return 0, errors.New("duplicate frame")
				}
				frames[m.Type] = true
			case "reference_image":
				refs++
			default:
				return 0, errors.New("only image inputs supported")
			}
		}
		if refs > maxReferences || (refs > 0 && len(frames) > 0) {
			return 0, errors.New("frame and reference modes cannot be combined")
		}
	}
	var rates map[string]int64
	switch region {
	case "eu-central-1", "ap-northeast-1", "us-east-1", "cn-hongkong", "cn-beijing":
		rates = map[string]int64{"480P": 41256, "720P": 82513, "1080P": 165025}
	case "ap-southeast-1":
		rates = map[string]int64{"480P": 50000, "720P": 100000, "1080P": 200000}
	default:
		return 0, errors.New("unsupported region")
	}
	rate := rates[r.Parameters.Resolution]
	if rate == 0 {
		return 0, errors.New("unsupported resolution")
	}
	return rate * int64(r.Parameters.Duration), nil
}

type Output struct {
	TaskID   string `json:"task_id"`
	Status   string `json:"task_status"`
	VideoURL string `json:"video_url"`
	Code     string `json:"code"`
}
type Response struct {
	GenerationID string   `json:"-"`
	PollingURL   string   `json:"-"`
	ActualCost   *float64 `json:"-"`
	Output       Output   `json:"output"`
	RequestID    string   `json:"request_id"`
	Code         string   `json:"code"`
	Usage        struct {
		Duration float64 `json:"duration"`
	} `json:"usage"`
}

type Client struct {
	router                bool
	scopeVersion          string
	endpoint, key, region string
	api, media            *http.Client
}

func NewClient(workspace, region, key string) (*Client, error) {
	if !label.MatchString(workspace) || !label.MatchString(region) || strings.TrimSpace(key) == "" || strings.ContainsAny(key, "\r\n") {
		return nil, errors.New("invalid workspace, region, or key")
	}
	if _, err := Quote(region, NewRequest("validation", "9:16", "720P", 5, true, nil)); err != nil {
		return nil, err
	}
	return &Client{
		endpoint: "https://" + workspace + "." + region + ".maas.aliyuncs.com",
		region:   region, key: key,
		api:   &http.Client{Timeout: 30 * time.Second, CheckRedirect: noRedirect},
		media: &http.Client{Timeout: 10 * time.Minute, CheckRedirect: noRedirect},
	}, nil
}
func noRedirect(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }

func (c *Client) call(ctx context.Context, method, path string, body []byte) (Response, error) {
	var response Response
	req, err := http.NewRequestWithContext(ctx, method, c.endpoint+path, bytes.NewReader(body))
	if err != nil {
		return response, errors.New("cannot construct provider request")
	}
	req.Header.Set("Authorization", "Bearer "+c.key)
	if method == "POST" {
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-DashScope-Async", "enable")
		// No provider-supported idempotency key is documented for this endpoint.
		// Never resend an ambiguous POST; prevent body replay and redirects.
		req.GetBody = nil
	}
	res, err := c.api.Do(req)
	if err != nil {
		return response, errors.New("provider transport error")
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return response, fmt.Errorf("provider HTTP %d", res.StatusCode)
	}
	raw, err := io.ReadAll(io.LimitReader(res.Body, 1<<20+1))
	if err != nil || len(raw) > 1<<20 {
		return response, errors.New("provider response exceeds limits")
	}
	if err = json.Unmarshal(raw, &response); err != nil {
		return response, errors.New("invalid provider response")
	}
	if response.Code != "" {
		return response, errors.New("provider rejected request")
	}
	return response, nil
}
func (c *Client) Submit(ctx context.Context, r Request) (Response, error) {
	if _, err := Quote(c.region, r); err != nil {
		return Response{}, err
	}
	b, err := json.Marshal(r)
	if err != nil {
		return Response{}, err
	}
	out, err := c.call(ctx, "POST", submitPath, b)
	if err == nil && !taskIDPattern.MatchString(out.Output.TaskID) {
		err = errors.New("provider returned no valid task ID")
	}
	return out, err
}
func (c *Client) Poll(ctx context.Context, id string) (Response, error) {
	if !taskIDPattern.MatchString(id) {
		return Response{}, errors.New("invalid provider task ID")
	}
	out, err := c.call(ctx, "GET", "/api/v1/tasks/"+id, nil)
	if err == nil && out.Output.TaskID != id {
		err = errors.New("provider task ID mismatch")
	}
	return out, err
}

// Download transfers only direct HTTPS Alibaba OSS results, without the API
// key and with no redirects. Both declared and actual length are bounded.
func (c *Client) Download(ctx context.Context, raw string, w io.Writer) error {
	u, err := url.Parse(raw)
	if err != nil || (c.router && !c.routerURL(raw)) || (!c.router && (u.Scheme != "https" || !resultHost.MatchString(u.Hostname()) || u.Port() != "" || u.User != nil || u.Fragment != "")) {
		return errors.New("unapproved result URL")
	}
	req, err := http.NewRequestWithContext(ctx, "GET", u.String(), nil)
	if err != nil {
		return errors.New("invalid result request")
	}
	if c.router {
		req.Header.Set("Authorization", "Bearer "+c.key)
	}
	res, err := c.media.Do(req)
	if err != nil {
		return errors.New("result download transport error")
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("result download HTTP %d", res.StatusCode)
	}
	const capBytes int64 = 1 << 30
	if res.ContentLength > capBytes {
		return errors.New("result too large")
	}
	// Standard MP4 files begin with an ISO-BMFF ftyp box.
	head := make([]byte, 12)
	if _, err = io.ReadFull(res.Body, head); err != nil || string(head[4:8]) != "ftyp" {
		return errors.New("invalid MP4 result")
	}
	if _, err = w.Write(head); err != nil {
		return err
	}
	n, err := io.Copy(w, io.LimitReader(res.Body, capBytes-int64(len(head))+1))
	if err != nil {
		return errors.New("result transfer incomplete")
	}
	total := n + int64(len(head))
	if total > capBytes || (res.ContentLength >= 0 && total != res.ContentLength) {
		return errors.New("result size mismatch")
	}
	return nil
}
