package happywan

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"time"
)

// Job is a local, durable receipt, written before any paid POST. It contains
// neither the API key nor prompt, media, signed URLs, or provider error body.
type Job struct {
	ID                string    `json:"id"`
	Endpoint          string    `json:"endpoint"`
	RequestHash       string    `json:"request_hash"`
	TaskID            string    `json:"task_id,omitempty"`
	RequestID         string    `json:"request_id,omitempty"`
	Status            string    `json:"status"`
	EstimatedMicroUSD int64     `json:"estimated_micro_usd"`
	Created           time.Time `json:"created"`
	LastPoll          time.Time `json:"last_poll,omitempty"`
	Output            string    `json:"output,omitempty"`
	UsageDuration     float64   `json:"usage_duration,omitempty"`
}

func (j Job) Terminal() bool {
	return j.Status == "succeeded" || j.Status == "failed" || j.Status == "canceled"
}

type Workflow struct {
	Client             *Client
	Dir                string
	DailyLimitMicroUSD int64
	now                func() time.Time // tests
}

func (w *Workflow) clock() time.Time {
	if w.now != nil {
		return w.now().UTC()
	}
	return time.Now().UTC()
}
func (w *Workflow) lock() (*os.File, error) {
	if w.Dir == "" {
		return nil, errors.New("journal directory required")
	}
	if err := os.MkdirAll(w.Dir, 0700); err != nil {
		return nil, err
	}
	info, err := os.Lstat(w.Dir)
	if err != nil || !info.IsDir() || info.Mode().Perm()&0077 != 0 {
		return nil, errors.New("journal directory must be private (0700)")
	}
	f, err := os.OpenFile(filepath.Join(w.Dir, ".lock"), os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return nil, err
	}
	if err = syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		f.Close()
		return nil, errors.New("another HappyWan operation is in progress")
	}
	return f, nil
}
func release(f *os.File) { _ = syscall.Flock(int(f.Fd()), syscall.LOCK_UN); _ = f.Close() }

func (w *Workflow) path(id string) string { return filepath.Join(w.Dir, id+".json") }
func (w *Workflow) read(id string) (Job, error) {
	if !taskIDPattern.MatchString(id) {
		return Job{}, errors.New("invalid local job ID")
	}
	f, err := os.Stat(w.path(id))
	if err != nil {
		return Job{}, err
	}
	if !f.Mode().IsRegular() || f.Size() > 1<<20 {
		return Job{}, errors.New("invalid job receipt")
	}
	b, err := os.ReadFile(w.path(id))
	if err != nil {
		return Job{}, err
	}
	var j Job
	if err = json.Unmarshal(b, &j); err != nil {
		return Job{}, err
	}
	if j.ID != id || j.EstimatedMicroUSD <= 0 || j.Created.IsZero() || j.Endpoint == "" || j.RequestHash == "" {
		return Job{}, errors.New("corrupt job receipt")
	}
	switch j.Status {
	case "sending", "pending", "running", "unknown", "download_pending", "succeeded", "failed", "canceled":
	default:
		return Job{}, errors.New("invalid job status")
	}
	return j, nil
}
func syncDir(dir string) error {
	f, err := os.Open(dir)
	if err != nil {
		return err
	}
	defer f.Close()
	return f.Sync()
}
func (w *Workflow) save(j Job) error {
	b, err := json.MarshalIndent(j, "", "  ")
	if err != nil {
		return err
	}
	f, err := os.CreateTemp(w.Dir, ".receipt-")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	defer f.Close()
	if _, err = f.Write(b); err != nil {
		return err
	}
	if err = f.Sync(); err != nil {
		return err
	}
	if err = f.Close(); err != nil {
		return err
	}
	if err = os.Rename(f.Name(), w.path(j.ID)); err != nil {
		return err
	}
	return syncDir(w.Dir)
}
func (w *Workflow) Inspect(id string) (Job, error) {
	f, err := w.lock()
	if err != nil {
		return Job{}, err
	}
	defer release(f)
	return w.read(id)
}

// Submit makes exactly one paid submission attempt. A durable "sending"
// receipt is committed first. If the process crashes before or after sending,
// the receipt remains blocking: there is no automatic repost.
func (w *Workflow) Submit(ctx context.Context, id string, r Request, confirmedMicroUSD int64) (Job, error) {
	if w.Client == nil || !taskIDPattern.MatchString(id) {
		return Job{}, errors.New("client and valid local job ID required")
	}
	cost, err := Quote(w.Client.region, r)
	if err != nil {
		return Job{}, err
	}
	if confirmedMicroUSD != cost || w.DailyLimitMicroUSD <= 0 {
		return Job{}, errors.New("exact cost confirmation and positive daily budget required")
	}
	requestBytes, err := json.Marshal(r)
	if err != nil {
		return Job{}, err
	}
	hash := fmt.Sprintf("%x", sha256.Sum256(requestBytes))
	lock, err := w.lock()
	if err != nil {
		return Job{}, err
	}
	defer release(lock)
	if existing, err := w.read(id); err == nil {
		if existing.RequestHash != hash || existing.Endpoint != w.Client.endpoint {
			return Job{}, errors.New("job ID already used for a different request")
		}
		return existing, nil
	} else if !errors.Is(err, os.ErrNotExist) {
		return Job{}, err
	}
	now := w.clock()
	entries, err := os.ReadDir(w.Dir)
	if err != nil {
		return Job{}, err
	}
	var today int64
	for _, entry := range entries {
		if !strings.HasSuffix(entry.Name(), ".json") {
			continue
		}
		previous, err := w.read(strings.TrimSuffix(entry.Name(), ".json"))
		if err != nil {
			return Job{}, err
		}
		// One unresolved submission at a time, across all configured workspaces.
		if !previous.Terminal() {
			return Job{}, errors.New("existing unresolved generation; inspect or resume it before submitting")
		}
		if previous.Created.Format("2006-01-02") == now.Format("2006-01-02") {
			if previous.EstimatedMicroUSD > w.DailyLimitMicroUSD-today {
				return Job{}, errors.New("daily estimate limit reached")
			}
			today += previous.EstimatedMicroUSD // conservative: even failed attempts count
		}
	}
	if cost > w.DailyLimitMicroUSD-today {
		return Job{}, errors.New("daily estimate limit reached")
	}
	j := Job{ID: id, Endpoint: w.Client.endpoint, RequestHash: hash, Status: "sending", EstimatedMicroUSD: cost, Created: now}
	if err = w.save(j); err != nil {
		return Job{}, err
	}
	reply, err := w.Client.Submit(ctx, r)
	if err != nil {
		j.Status = "unknown"
		j.RequestID = reply.RequestID
		if e := w.save(j); e != nil {
			return j, fmt.Errorf("submission unresolved; receipt preserved, save error: %w", e)
		}
		return j, errors.New("submission unresolved; reconcile in Model Studio, do not submit again")
	}
	j.TaskID = reply.Output.TaskID
	j.RequestID = reply.RequestID
	j.Status = "pending"
	if err = w.save(j); err != nil {
		return j, errors.New("task accepted but receipt update failed; preserve receipt and reconcile, do not submit again")
	}
	return j, nil
}

// Advance polls a known task at most once per 15s and atomically saves a
// successful result. On failures it preserves the known task, not a new POST.
func (w *Workflow) Advance(ctx context.Context, id string) (Job, error) {
	if w.Client == nil {
		return Job{}, errors.New("client required")
	}
	lock, err := w.lock()
	if err != nil {
		return Job{}, err
	}
	defer release(lock)
	j, err := w.read(id)
	if err != nil {
		return j, err
	}
	if j.Endpoint != w.Client.endpoint {
		return j, errors.New("workspace/region mismatch")
	}
	if j.Terminal() {
		return j, nil
	}
	if j.TaskID == "" {
		return j, errors.New("no provider task ID; reconcile before submitting again")
	}
	now := w.clock()
	if !j.LastPoll.IsZero() && now.Sub(j.LastPoll) < PollInterval {
		return j, nil
	}
	j.LastPoll = now
	if err = w.save(j); err != nil {
		return j, err
	}
	reply, err := w.Client.Poll(ctx, j.TaskID)
	if err != nil {
		return j, err
	}
	switch reply.Output.Status {
	case "PENDING":
		j.Status = "pending"
	case "RUNNING":
		j.Status = "running"
	case "FAILED":
		j.Status = "failed"
	case "CANCELED":
		j.Status = "canceled"
	case "UNKNOWN":
		j.Status = "unknown"
	case "SUCCEEDED":
		j.Status = "download_pending"
		j.UsageDuration = reply.Usage.Duration
		if err = w.save(j); err != nil {
			return j, err
		}
		if err = w.saveVideo(ctx, j.ID, reply.Output.VideoURL); err != nil {
			return j, err
		}
		j.Output = j.ID + ".mp4"
		j.Status = "succeeded"
	default:
		return j, errors.New("unrecognized provider status")
	}
	if err = w.save(j); err != nil {
		return j, err
	}
	return j, nil
}
func (w *Workflow) saveVideo(ctx context.Context, id, raw string) error {
	f, err := os.CreateTemp(w.Dir, ".video-")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	defer f.Close()
	if err = w.Client.Download(ctx, raw, f); err != nil {
		return err
	}
	if err = f.Sync(); err != nil {
		return err
	}
	if err = f.Close(); err != nil {
		return err
	}
	if err = os.Rename(f.Name(), filepath.Join(w.Dir, id+".mp4")); err != nil {
		return err
	}
	return syncDir(w.Dir)
}
