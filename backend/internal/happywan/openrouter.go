package happywan

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"
)

var routerModels = []string{"x-ai/grok-imagine-video-1.5-lite", "x-ai/grok-imagine-video", "alibaba/happywan", "bytedance/seedance-2.6-flash", "bytedance/seedance-2.5"}

type ModelInfo struct {
	ReferenceLimit   int      `json:"reference_limit"`
	ID               string   `json:"id"`
	Name             string   `json:"name"`
	Provider         string   `json:"provider"`
	Durations        []int    `json:"durations"`
	Resolutions      []string `json:"resolutions"`
	Ratios           []string `json:"ratios"`
	Audio            bool     `json:"audio"`
	Frames           []string `json:"frame_images"`
	PricingAvailable bool     `json:"pricing_available"`
}
type routerModel struct {
	Inputs []struct {
		Type string `json:"type"`
	} `json:"input_modalities"`
	ID          string            `json:"id"`
	Name        string            `json:"name"`
	Durations   []int             `json:"supported_durations"`
	Resolutions []string          `json:"supported_resolutions"`
	Ratios      []string          `json:"supported_aspect_ratios"`
	Frames      []string          `json:"supported_frame_images"`
	Sizes       []string          `json:"supported_sizes"`
	Audio       *bool             `json:"generate_audio"`
	Prices      map[string]string `json:"pricing_skus"`
	Required    []string          `json:"required_input_modalities"`
	Outputs     []struct {
		Parameters map[string]json.RawMessage `json:"supported_parameters"`
	} `json:"output_modalities"`
}

func NewOpenRouter(origin, key string) (*Client, error) {
	if origin == "" {
		origin = "https://openrouter.ai"
	}
	if !slices.Contains([]string{"https://openrouter.ai", "https://eu.openrouter.ai", "https://us.openrouter.ai"}, origin) || strings.TrimSpace(key) == "" || strings.ContainsAny(key, "\r\n") {
		return nil, errors.New("invalid OpenRouter configuration")
	}
	return &Client{endpoint: origin, key: key, region: origin, router: true,
		api: &http.Client{Timeout: 30 * time.Second, CheckRedirect: noRedirect}, media: &http.Client{Timeout: 10 * time.Minute, CheckRedirect: noRedirect}}, nil
}
func (c *Client) provider() string {
	if c.router {
		return "openrouter"
	}
	return "happywan"
}
func (c *Client) routerURL(raw string) bool {
	u, e := url.Parse(raw)
	if e != nil || u.User != nil || u.Fragment != "" {
		return false
	}
	return u.Scheme+"://"+u.Host == c.endpoint && strings.HasPrefix(u.Path, "/api/v1/videos/") && !strings.Contains(u.Path, "..")
}

type routerHTTPError int

func (e routerHTTPError) Error() string { return fmt.Sprintf("OpenRouter HTTP %d", int(e)) }
func definitiveRouterRejection(err error) bool {
	var e routerHTTPError
	if !errors.As(err, &e) {
		return false
	}
	switch int(e) {
	case 400, 401, 402, 403, 404, 413, 429:
		return true
	}
	return false
}
func (c *Client) routerCall(ctx context.Context, method, raw, id string, body []byte, output any) error {
	if raw != c.endpoint+"/api/v1/videos" && !c.routerURL(raw) {
		return errors.New("invalid OpenRouter request URL")
	}
	req, e := http.NewRequestWithContext(ctx, method, raw, bytes.NewReader(body))
	if e != nil {
		return errors.New("invalid request")
	}
	req.Header.Set("Authorization", "Bearer "+c.key)
	if method == "POST" {
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Idempotency-Key", id)
		req.GetBody = nil
	}
	res, e := c.api.Do(req)
	if e != nil {
		return errors.New("OpenRouter transport error")
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return routerHTTPError(res.StatusCode)
	}
	rawBody, e := io.ReadAll(io.LimitReader(res.Body, 4<<20+1))
	if e != nil || len(rawBody) > 4<<20 {
		return errors.New("invalid response size")
	}
	if json.Unmarshal(rawBody, output) != nil {
		return errors.New("invalid OpenRouter response")
	}
	return nil
}
func (c *Client) routerCatalog(ctx context.Context) ([]routerModel, error) {
	var list struct {
		Data []routerModel `json:"data"`
	}
	e := c.routerCall(ctx, "GET", c.endpoint+"/api/v1/videos/models", "", nil, &list)
	return list.Data, e
}
func (c *Client) Models(ctx context.Context) ([]ModelInfo, error) {
	if !c.router {
		d := []int{}
		for i := 2; i <= 45; i++ {
			d = append(d, i)
		}
		return []ModelInfo{{maxReferences, Model, "HappyWan (direct)", "happywan", d, []string{"480P", "720P", "1080P"}, []string{"16:9", "9:16", "1:1", "4:3", "3:4", "21:9"}, true, []string{"first_frame", "last_frame", "reference_image"}, true}}, nil
	}
	raw, e := c.routerCatalog(ctx)
	if e != nil {
		return nil, e
	}
	list := []ModelInfo{}
	for _, id := range routerModels {
		for _, m := range raw {
			if m.ID == id {
				available := false
				for _, d := range m.Durations {
					for _, res := range m.Resolutions {
						for _, ratio := range m.Ratios {
							r := NewRequest("quote", ratio, res, d, m.Audio != nil && *m.Audio, nil)
							r.Model = id
							if _, e := routerPrice(m, r); e == nil {
								available = true
							}
						}
					}
				}
				durations := []int{}
				for _, d := range m.Durations {
					if d > 0 && d <= 45 {
						durations = append(durations, d)
					}
				}
				list = append(list, ModelInfo{m.referenceLimit(), m.ID, m.Name, "openrouter", durations, m.Resolutions, m.Ratios, m.Audio != nil && *m.Audio, m.Frames, available})
			}
		}
	}
	return list, nil
}
func (c *Client) quote(ctx context.Context, r Request) (int64, error) {
	return c.estimate(ctx, r, 0)
}
func (c *Client) estimate(ctx context.Context, r Request, photoCount int) (int64, error) {
	if photoCount < 0 || photoCount > maxReferences || (photoCount > 0 && (!c.router || len(r.Input.Media) > 0)) {
		return 0, errors.New("invalid reference count")
	}
	if !c.router {
		return Quote(c.region, r)
	}
	if !slices.Contains(routerModels, r.Model) {
		return 0, errors.New("unsupported model")
	}
	models, e := c.routerCatalog(ctx)
	if e != nil {
		return 0, e
	}
	for _, m := range models {
		if m.ID == r.Model {
			return routerEstimate(m, r, photoCount)
		}
	}
	return 0, errors.New("model unavailable")
}
func routerPrice(m routerModel, r Request) (int64, error) {
	return routerEstimate(m, r, 0)
}
func routerEstimate(m routerModel, r Request, photoCount int) (int64, error) {
	if photoCount > m.referenceLimit() {
		return 0, errors.New("unsupported references")
	}
	imageCount := len(r.Input.Media) + photoCount
	p := r.Parameters
	if p.Duration < 1 || p.Duration > 45 || !slices.Contains(m.Durations, p.Duration) || !slices.Contains(m.Resolutions, p.Resolution) || !slices.Contains(m.Ratios, p.Ratio) || strings.TrimSpace(r.Input.Prompt) == "" || len([]rune(r.Input.Prompt)) > 4000 {
		return 0, errors.New("unsupported parameters")
	}
	toggle := false
	for _, o := range m.Outputs {
		if _, ok := o.Parameters["generate_audio"]; ok {
			toggle = true
		}
	}
	if !toggle && p.Audio != (m.Audio != nil && *m.Audio) {
		return 0, errors.New("unsupported audio option")
	}
	for _, required := range m.Required {
		if required != "text" && required != "image" {
			return 0, errors.New("required media unsupported")
		}
		if required == "image" && imageCount == 0 {
			return 0, errors.New("image required")
		}
	}
	if len(r.Input.Media) > 0 && r.Input.Media[0].Type == "reference_image" {
		if !validReferences(r.Input.Media, m.referenceLimit()) {
			return 0, errors.New("unsupported references")
		}
	} else {
		seen := map[string]bool{}
		for _, media := range r.Input.Media {
			if media.Type == "reference_image" || !slices.Contains(m.Frames, media.Type) || seen[media.Type] {
				return 0, errors.New("unsupported frame")
			}
			seen[media.Type] = true
			u, e := url.Parse(media.URL)
			if e != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || u.Port() != "" || u.Fragment != "" {
				return 0, errors.New("invalid frame URL")
			}
		}
	}
	// Restrict to well understood price keys; fail closed for video-token billing,
	// unknown minima, unknown per-input fees or unsupported quality tiers.
	rate := 0.0
	tokenRate := 0.0
	imageFee := 0.0
	minimum := 0.0
	audio := "without_audio"
	if p.Audio {
		audio = "with_audio"
	}
	res := strings.ToLower(p.Resolution)
	for name, value := range m.Prices {
		v, e := strconv.ParseFloat(value, 64)
		if e != nil || math.IsNaN(v) || math.IsInf(v, 0) || v < 0 {
			return 0, errors.New("unknown pricing")
		}
		k := strings.ToLower(name)
		switch {
		case k == "cents_per_image_input":
			imageFee = v / 100
		case k == "minimum_cents_per_generation":
			minimum = v / 100
		case strings.HasPrefix(k, "cents_per_video_output_second_"):
			if strings.TrimPrefix(k, "cents_per_video_output_second_") == res {
				rate = math.Max(rate, v/100)
			}
		case strings.HasPrefix(k, "input_video_seconds_"):
		// Input video is prohibited.
		case k == "video_tokens" || k == "video_tokens_1080p" || k == "video_tokens_without_audio":
			if k == "video_tokens" || (k == "video_tokens_1080p" && res == "1080p") || (k == "video_tokens_without_audio" && !p.Audio) {
				tokenRate = math.Max(tokenRate, v)
			}
		case k == "video_tokens_with_video_input" || k == "video_tokens_1080p_with_video_input":
		// No input video.
		case k == "cents_per_second_output":
			rate = math.Max(rate, v/100)
		case k == "duration_seconds":
			rate = math.Max(rate, v)
		case strings.HasPrefix(k, "duration_seconds_"):
			suffix := strings.TrimPrefix(k, "duration_seconds_")
			valid := false
			for _, a := range []string{"with_audio", "without_audio"} {
				if suffix == a {
					valid = true
					if a == audio {
						rate = math.Max(rate, v)
					}
				}
				for _, q := range []string{"480p", "720p", "1080p", "4k", "2k", "540p", "360p"} {
					if suffix == a+"_"+q {
						valid = true
						if a == audio && q == res {
							rate = math.Max(rate, v)
						}
					}
				}
			}
			for _, q := range []string{"480p", "720p", "1080p", "4k", "2k", "540p", "360p"} {
				if suffix == q {
					valid = true
					if q == res {
						rate = math.Max(rate, v)
					}
				}
			}
			if !valid {
				return 0, errors.New("unknown pricing SKU")
			}
		default:
			return 0, errors.New("unhandled pricing SKU")
		}
	}
	if tokenRate > 0 {
		if m.ID != "bytedance/seedance-2.5" && m.ID != "bytedance/seedance-2.6-flash" {
			return 0, errors.New("unknown token formula")
		}
		size, pixels := seedanceSize(p.Resolution, p.Ratio)
		if pixels == 0 || !slices.Contains(m.Sizes, size) {
			return 0, errors.New("unknown output dimensions")
		}
		rate = math.Max(rate, float64(pixels)*24/1024*tokenRate)
	}
	if rate <= 0 {
		return 0, errors.New("price unavailable")
	}
	amount := math.Max(minimum, rate*float64(p.Duration)+imageFee*float64(imageCount))
	if amount <= 0 || amount > 10000 {
		return 0, errors.New("invalid estimated cost")
	}
	return int64(math.Ceil(amount*1e6 - 1e-8)), nil
}

type routerReply struct {
	ID           string   `json:"id"`
	GenerationID string   `json:"generation_id"`
	Status       string   `json:"status"`
	PollingURL   string   `json:"polling_url"`
	Unsigned     []string `json:"unsigned_urls"`
	Usage        struct {
		Cost   *float64 `json:"cost"`
		IsBYOK bool     `json:"is_byok"`
	} `json:"usage"`
}

func (c *Client) routerResult(r routerReply) (Response, error) {
	var out Response
	if !taskIDPattern.MatchString(r.ID) {
		return out, errors.New("invalid provider job ID")
	}
	out.Output.TaskID = r.ID
	out.GenerationID = r.GenerationID
	out.PollingURL = r.PollingURL
	if r.PollingURL != "" && (!c.routerURL(r.PollingURL) || !c.jobURL(r.PollingURL, r.ID, false)) {
		return out, errors.New("invalid polling URL")
	}
	switch r.Status {
	case "pending":
		out.Output.Status = "PENDING"
	case "in_progress":
		out.Output.Status = "RUNNING"
	case "completed":
		out.Output.Status = "SUCCEEDED"
	case "failed", "expired":
		out.Output.Status = "FAILED"
	case "cancelled":
		out.Output.Status = "CANCELED"
	default:
		out.Output.Status = "UNKNOWN"
	}
	if len(r.Unsigned) > 0 && c.routerURL(r.Unsigned[0]) && c.jobURL(r.Unsigned[0], r.ID, true) {
		out.Output.VideoURL = r.Unsigned[0]
	}
	if !r.Usage.IsBYOK && r.Usage.Cost != nil && *r.Usage.Cost >= 0 && *r.Usage.Cost < 100000 {
		out.ActualCost = r.Usage.Cost
	}
	return out, nil
}
func (c *Client) routerSubmit(ctx context.Context, id string, r Request) (Response, error) {
	p := r.Parameters
	// Explicit duration and resolution; no task extension or input video.
	body := map[string]any{"model": r.Model, "prompt": r.Input.Prompt, "duration": p.Duration, "resolution": p.Resolution, "aspect_ratio": p.Ratio, "generate_audio": p.Audio}
	if strings.HasPrefix(r.Model, "bytedance/seedance-") {
		size, pixels := seedanceSize(p.Resolution, p.Ratio)
		if pixels == 0 {
			return Response{}, errors.New("unknown output dimensions")
		}
		delete(body, "resolution")
		delete(body, "aspect_ratio")
		body["size"] = size
	}
	if len(r.Input.Media) > 0 {
		key := "frame_images"
		images := []map[string]any{}
		for _, m := range r.Input.Media {
			item := map[string]any{"type": "image_url", "image_url": map[string]string{"url": m.URL}}
			if m.Type == "reference_image" {
				key = "input_references"
			} else {
				item["frame_type"] = m.Type
			}
			images = append(images, item)
		}
		body[key] = images
	}
	encoded, e := json.Marshal(body)
	if e != nil {
		return Response{}, e
	}
	var reply routerReply
	providerID := id
	if c.scopeVersion != "" {
		providerID = fmt.Sprintf("ff-byok-%x", sha256.Sum256([]byte(c.scopeVersion+":"+id)))
	}
	if e = c.routerCall(ctx, "POST", c.endpoint+"/api/v1/videos", providerID, encoded, &reply); e != nil {
		return Response{}, e
	}
	out, e := c.routerResult(reply)
	if e == nil && out.PollingURL == "" {
		e = errors.New("missing polling URL")
	}
	return out, e
}
func (c *Client) routerPoll(ctx context.Context, j Job) (Response, error) {
	var reply routerReply
	if !c.routerURL(j.PollingURL) || !c.jobURL(j.PollingURL, j.TaskID, false) {
		return Response{}, errors.New("invalid saved polling URL")
	}
	if e := c.routerCall(ctx, "GET", j.PollingURL, "", nil, &reply); e != nil {
		return Response{}, e
	}
	if reply.ID != j.TaskID {
		return Response{}, errors.New("provider job ID mismatch")
	}
	return c.routerResult(reply)
}

func seedanceSize(res, ratio string) (string, int) {
	dimensions := map[string]map[string]string{
		"480p":  {"16:9": "854x480", "4:3": "752x560", "1:1": "640x640", "3:4": "560x752", "9:16": "480x854", "21:9": "992x432"},
		"720p":  {"16:9": "1280x720", "4:3": "1112x834", "1:1": "960x960", "3:4": "834x1112", "9:16": "720x1280", "21:9": "1470x630"},
		"1080p": {"16:9": "1920x1080", "4:3": "1440x1080", "1:1": "1080x1080", "3:4": "1080x1440", "9:16": "1080x1920", "21:9": "2520x1080"},
	}
	size := dimensions[strings.ToLower(res)][ratio]
	var x, y int
	if _, e := fmt.Sscanf(size, "%dx%d", &x, &y); e != nil {
		return "", 0
	}
	return size, x * y
}

func (c *Client) jobURL(raw, id string, content bool) bool {
	u, e := url.Parse(raw)
	if e != nil {
		return false
	}
	path := "/api/v1/videos/" + id
	if content {
		path += "/content"
		for k := range u.Query() {
			if k != "index" {
				return false
			}
		}
	} else if u.RawQuery != "" {
		return false
	}
	return u.Path == path
}

// NewAccountOpenRouter uses a random storage version as scope, never a key hash.
func NewAccountOpenRouter(key, version string, transport http.RoundTripper) (*Client, error) {
	if version == "" {
		return nil, errors.New("key version required")
	}
	c, e := NewOpenRouter("https://openrouter.ai", key)
	if e != nil {
		return nil, e
	}
	c.scopeVersion = version
	if transport != nil {
		c.api.Transport = transport
		c.media.Transport = transport
	}
	return c, nil
}
func (c *Client) scope() string {
	if c.scopeVersion != "" {
		return c.scopeVersion
	}
	return fmt.Sprintf("%x", sha256.Sum256([]byte(c.key)))
}

type KeyInfo struct {
	Usage          *float64 `json:"usage,omitempty"`
	Limit          *float64 `json:"limit"`
	LimitRemaining *float64 `json:"limit_remaining"`
}

var ErrInvalidAPIKey = errors.New("invalid OpenRouter API key")

func (c *Client) KeyInfo(ctx context.Context) (KeyInfo, error) {
	var result struct {
		Data *KeyInfo `json:"data"`
	}
	if !c.router || c.endpoint != "https://openrouter.ai" {
		return KeyInfo{}, errors.New("invalid key endpoint")
	}
	req, e := http.NewRequestWithContext(ctx, "GET", c.endpoint+"/api/v1/key", nil)
	if e != nil {
		return KeyInfo{}, e
	}
	req.Header.Set("Authorization", "Bearer "+c.key)
	res, e := c.api.Do(req)
	if e != nil {
		return KeyInfo{}, errors.New("OpenRouter unavailable")
	}
	defer res.Body.Close()
	if res.StatusCode == 401 || res.StatusCode == 403 {
		return KeyInfo{}, ErrInvalidAPIKey
	}
	if res.StatusCode != 200 {
		return KeyInfo{}, errors.New("OpenRouter unavailable")
	}
	b, e := io.ReadAll(io.LimitReader(res.Body, 1<<20+1))
	if e != nil || len(b) > 1<<20 || json.Unmarshal(b, &result) != nil || result.Data == nil {
		return KeyInfo{}, errors.New("invalid key response")
	}
	return *result.Data, nil
}

// Balance is optional. Some inference keys cannot read account-wide credits.
func (c *Client) Balance(ctx context.Context) *float64 {
	if !c.router || c.endpoint != "https://openrouter.ai" {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	req, e := http.NewRequestWithContext(ctx, "GET", c.endpoint+"/api/v1/credits", nil)
	if e != nil {
		return nil
	}
	req.Header.Set("Authorization", "Bearer "+c.key)
	res, e := c.api.Do(req)
	if e != nil {
		return nil
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil
	}
	var result struct {
		Data struct {
			Credits *float64 `json:"total_credits"`
			Usage   *float64 `json:"total_usage"`
		} `json:"data"`
	}
	b, e := io.ReadAll(io.LimitReader(res.Body, 65537))
	if e != nil || len(b) > 65536 || json.Unmarshal(b, &result) != nil || result.Data.Credits == nil || result.Data.Usage == nil {
		return nil
	}
	balance := *result.Data.Credits - *result.Data.Usage
	if math.IsInf(balance, 0) {
		return nil
	}
	return &balance
}
