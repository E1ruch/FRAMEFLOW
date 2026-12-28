package happywan

import (
	"bufio"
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
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

const SpeechModel = "google/gemini-3.8-flash-tts"
const maxWave = 32 << 20

var speechVoices = strings.Fields("Zephyr Puck Charon Kore Fenrir Leda Orus Aoede Callirrhoe Autonoe Enceladus Iapetus Umbriel Algieba Despina Erinome Algenib Rasalgethi Laomedeia Achernar Alnilam Schedar Gacrux Pulcherrima Achird Zubenelgenubi Vindemiatrix Sadachbia Sadaltager Sulafat")
var emotions = map[string]string{
	"natural": "Говори свободно, с живой разговорной интонацией.",
	"warm":    "Говори тепло и доверительно, с лёгкой улыбкой.",
	"joy":     "Говори с искренней радостью и предвкушением.",
	"fear":    "Говори тревожно, чуть сбиваясь на вдохе.",
	"anger":   "Сдерживай гнев, выделяй ключевые слова, без крика.",
	"sad":     "Говори тихо, с грустью и короткими паузами.",
	"whisper": "Шепчи разборчиво, словно боишься, что нас услышат.",
}

type SpeechRequest struct {
	Preview   bool   `json:"preview,omitempty"`
	ID        string `json:"id"`
	Shot      string `json:"shot_id"`
	Voice     string `json:"voice"`
	Emotion   string `json:"emotion"`
	Text      string `json:"text"`
	Direction string `json:"direction"`
	Confirmed int64  `json:"confirmed_micro_usd"`
}

func (s SpeechRequest) instructions() string {
	return "Озвучь только текст реплики по-русски. Ты актёр в живой сцене, обращаешься к собеседнику. Избегай дикторской подачи. Не зачитывай указания. " + emotions[s.Emotion] + " " + s.Direction
}
func (s SpeechRequest) Valid() bool {
	return ((s.Preview && s.Shot == "") || (!s.Preview && taskIDPattern.MatchString(s.Shot))) && slices.Contains(speechVoices, s.Voice) && emotions[s.Emotion] != "" && strings.TrimSpace(s.Text) != "" && utf8.RuneCountInString(s.Text) <= 1000 && utf8.RuneCountInString(s.Direction) <= 200
}

func (c *Client) speechGet(ctx context.Context, path string, out any) error {
	req, err := http.NewRequestWithContext(ctx, "GET", c.endpoint+path, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+c.key)
	resp, err := c.api.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return errors.New("speech metadata unavailable")
	}
	return json.NewDecoder(io.LimitReader(resp.Body, 8<<20)).Decode(out)
}

// The input and duration are estimates, not a provider spending cap.
func (c *Client) SpeechQuote(ctx context.Context, s SpeechRequest) (int64, error) {
	if !s.Valid() || !c.router {
		return 0, errors.New("invalid request")
	}
	var prices struct {
		Data []struct {
			ID      string
			Pricing map[string]string
		}
	}
	if err := c.speechGet(ctx, "/api/v1/models?output_modalities=speech", &prices); err != nil {
		return 0, err
	}
	for _, m := range prices.Data {
		if m.ID != SpeechModel {
			continue
		}
		input, e1 := strconv.ParseFloat(m.Pricing["prompt"], 64)
		output, e2 := strconv.ParseFloat(m.Pricing["completion"], 64)
		if e1 != nil || e2 != nil || !(input > 0 && output > 0) {
			break
		}
		seconds := 2 + math.Ceil(float64(utf8.RuneCountInString(s.Text))/10)
		estimate := math.Ceil(1e6 * (input*float64(utf8.RuneCountInString(s.instructions()+s.Text)) + output*25*seconds))
		if estimate > 0 && estimate < 1e12 {
			return int64(estimate), nil
		}
	}
	return 0, errors.New("speech pricing unavailable")
}

var ErrSpeechPrice = errors.New("speech estimate changed")
var ErrSpeechBudget = errors.New("budget or pending job")

type BindSpeech func(func() error) error

func (w *Workflow) Speak(ctx context.Context, s SpeechRequest, bind BindSpeech) (Job, error) {
	if w.Client == nil || !w.Client.router || !s.Valid() || !strings.HasPrefix(s.ID, "tts-") || !taskIDPattern.MatchString(s.ID) || bind == nil {
		return Job{}, errors.New("invalid speech request")
	}
	data, _ := json.Marshal(s)
	hash := fmt.Sprintf("%x", sha256.Sum256(data))
	lock, err := w.lock()
	if err != nil {
		return Job{}, err
	}
	defer release(lock)
	if old, e := w.read(s.ID); e == nil {
		if !old.Speech || old.RequestHash != hash {
			return Job{}, errors.New("different request")
		}
		return old, nil
	} else if !errors.Is(e, os.ErrNotExist) {
		return Job{}, e
	}
	cost, err := w.Client.SpeechQuote(ctx, s)
	if err != nil || cost != s.Confirmed {
		return Job{}, ErrSpeechPrice
	}
	now := w.clock()
	if err = w.checkBudget(now, cost); err != nil {
		return Job{}, ErrSpeechBudget
	}
	j := Job{Speech: true, ShotID: s.Shot, ID: s.ID, Model: SpeechModel, Provider: "openrouter", Endpoint: w.Client.endpoint, Scope: w.Client.scope(), Created: now, EstimatedMicroUSD: cost, RequestHash: hash, Status: "sending"}
	if s.Preview {
		j.PreviewVoice = s.Voice
	}
	if err = bind(func() error { return w.save(j) }); err != nil {
		if _, e := w.read(j.ID); e == nil {
			j.Status = "failed"
			_ = w.save(j)
		}
		return Job{}, err
	}
	// Once committed, finish even if the browser navigates away or the proxy times out.
	sendCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Minute)
	defer cancel()
	wave, err := w.Client.synthesize(sendCtx, s, &j)
	j.Status = "unknown"
	if definitiveRouterRejection(err) {
		j.Status = "failed"
	} else if err == nil {
		if w.saveWave(j.ID, wave) == nil {
			j.Output = j.ID + ".wav"
			j.Status = "succeeded"
		}
	}
	if err = w.save(j); err != nil {
		return Job{}, err
	}
	return j, nil
}

func (c *Client) synthesize(ctx context.Context, s SpeechRequest, j *Job) ([]byte, error) {
	body, _ := json.Marshal(map[string]string{"model": SpeechModel, "input": s.Text, "instructions": s.instructions(), "voice": s.Voice, "response_format": "wav", "stream_format": "sse"})
	req, err := http.NewRequestWithContext(ctx, "POST", c.endpoint+"/api/v1/audio/speech", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+c.key)
	req.Header.Set("Content-Type", "application/json")
	client := *c.api
	client.Timeout = 110 * time.Second
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return nil, routerHTTPError(resp.StatusCode)
	}
	if id := resp.Header.Get("X-Generation-Id"); taskIDPattern.MatchString(id) {
		j.GenerationID = id
	}
	var wave []byte
	if strings.HasPrefix(resp.Header.Get("Content-Type"), "text/event-stream") {
		wave, err = readSpeechEvents(resp.Body, j)
	} else {
		wave, err = io.ReadAll(io.LimitReader(resp.Body, maxWave+1))
	}
	if err != nil || len(wave) <= 44 || len(wave) > maxWave || string(wave[:4]) != "RIFF" || string(wave[8:12]) != "WAVE" {
		return nil, errors.New("invalid speech audio")
	}
	return wave, nil
}

func readSpeechEvents(r io.Reader, j *Job) ([]byte, error) {
	scanner := bufio.NewScanner(io.LimitReader(r, 64<<20))
	scanner.Buffer(nil, 48<<20)
	var wave []byte
	for scanner.Scan() {
		line, ok := strings.CutPrefix(scanner.Text(), "data:")
		if !ok {
			continue
		}
		var ev struct {
			Type  string
			Audio []byte
			Usage struct {
				Cost *float64
				BYOK bool `json:"is_byok"`
			}
		}
		if json.Unmarshal([]byte(line), &ev) != nil {
			break
		}
		switch ev.Type {
		case "speech.audio.delta":
			if len(wave)+len(ev.Audio) > maxWave {
				return nil, errors.New("audio too large")
			}
			wave = append(wave, ev.Audio...)
		case "speech.audio.done":
			if cost := ev.Usage.Cost; cost != nil && *cost >= 0 && *cost < 1e6 && !ev.Usage.BYOK {
				j.ActualCost = cost
			}
			return wave, nil
		case "error", "speech.audio.error":
			return nil, errors.New("speech interrupted")
		}
	}
	return nil, errors.New("incomplete speech stream")
}

func (w *Workflow) saveWave(id string, data []byte) error {
	f, err := os.CreateTemp(w.Dir, ".wave-")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	defer f.Close()
	if _, err = f.Write(data); err != nil {
		return err
	}
	if err = f.Sync(); err != nil {
		return err
	}
	if err = f.Close(); err != nil {
		return err
	}
	if err = os.Rename(f.Name(), filepath.Join(w.Dir, id+".wav")); err != nil {
		return err
	}
	return syncDir(w.Dir)
}

// Cost lookup never resubmits speech. Caller holds the account lock.
func (w *Workflow) ReconcileSpeech(ctx context.Context, j Job) {
	if !j.Speech || j.Status != "succeeded" || j.ActualCost != nil || j.GenerationID == "" || w.Client == nil || w.Client.scope() != j.Scope {
		return
	}
	var result struct {
		Data struct {
			ID   string
			Cost *float64 `json:"total_cost"`
			BYOK bool     `json:"is_byok"`
		}
	}
	if w.Client.speechGet(ctx, "/api/v1/generation?id="+url.QueryEscape(j.GenerationID), &result) != nil {
		return
	}
	d := result.Data
	if d.ID == j.GenerationID && d.Cost != nil && *d.Cost >= 0 && *d.Cost < 1e6 && !d.BYOK {
		j.ActualCost = d.Cost
		_ = w.save(j)
	}
}
