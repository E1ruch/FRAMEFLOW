package happywan

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"syscall"
	"time"
)

// Job is a local, durable receipt, written before any paid POST. It contains
// neither the API key nor prompt, media, signed URLs, or provider error body.
type Job struct {
	PreviewVoice      string    `json:"preview_voice,omitempty"`
	Speech            bool      `json:"speech,omitempty"`
	ShotID            string    `json:"shot_id,omitempty"`
	Provider          string    `json:"provider,omitempty"`
	Model             string    `json:"model,omitempty"`
	GenerationID      string    `json:"generation_id,omitempty"`
	PollingURL        string    `json:"polling_url,omitempty"`
	ActualCost        *float64  `json:"actual_cost_usd,omitempty"`
	Scope             string    `json:"scope,omitempty"`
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
	LastError         string    `json:"last_error,omitempty"`
}

func (j Job) Terminal() bool {
	return j.Status == "succeeded" || j.Status == "failed" || j.Status == "canceled"
}

type Workflow struct {
	BindShot   func(context.Context, string, string, Request, func() error) error
	OnTerminal func(Job)

	Client               *Client
	Dir                  string
	DailyLimitMicroUSD   int64
	UnlimitedDailyBudget bool
	now                  func() time.Time // tests
}

func (w *Workflow) clock() time.Time {
	if w.now != nil {
		return w.now().UTC()
	}
	return time.Now().UTC()
}
func (w *Workflow) checkDir() error {
	if w.Dir == "" {
		return errors.New("journal directory required")
	}
	info, err := os.Lstat(w.Dir)
	if err != nil {
		return err
	}
	if !info.IsDir() || info.Mode().Perm()&0077 != 0 {
		return errors.New("journal directory must be private (0700)")
	}
	return nil
}
func (w *Workflow) lock() (*os.File, error) {
	if w.Dir == "" {
		return nil, errors.New("journal directory required")
	}
	if err := os.MkdirAll(w.Dir, 0700); err != nil {
		return nil, err
	}
	if err := w.checkDir(); err != nil {
		return nil, err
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
	if err = syncDir(w.Dir); err != nil {
		return err
	}
	if j.ShotID != "" && j.Terminal() && w.OnTerminal != nil {
		w.OnTerminal(j)
	}
	return nil
}

// Receipts are atomically replaced, so readers do not need the exclusive
// submit/poll lock and remain responsive during a slow provider call.
func (w *Workflow) Inspect(id string) (Job, error) {
	if err := w.checkDir(); err != nil {
		return Job{}, err
	}
	return w.read(id)
}
func (w *Workflow) List() ([]Job, error) {
	jobs := []Job{}
	if err := w.checkDir(); errors.Is(err, os.ErrNotExist) {
		return jobs, nil
	} else if err != nil {
		return nil, err
	}
	entries, err := os.ReadDir(w.Dir)
	if err != nil {
		return nil, err
	}
	for _, entry := range entries {
		if !strings.HasSuffix(entry.Name(), ".json") {
			continue
		}
		j, err := w.read(strings.TrimSuffix(entry.Name(), ".json"))
		if err != nil {
			return nil, err
		}
		jobs = append(jobs, j)
	}
	sort.Slice(jobs, func(i, j int) bool { return jobs[i].Created.After(jobs[j].Created) })
	return jobs, nil
}

// OpenResult serves only the completed, local MP4 associated with a receipt.
func (w *Workflow) OpenResult(id string) (*os.File, os.FileInfo, error) {
	j, err := w.Inspect(id)
	if err != nil {
		return nil, nil, err
	}
	if j.Status != "succeeded" || j.Output != id+".mp4" {
		return nil, nil, errors.New("result not ready")
	}
	path := filepath.Join(w.Dir, j.Output)
	info, err := os.Lstat(path)
	if err != nil {
		return nil, nil, err
	}
	if !info.Mode().IsRegular() {
		return nil, nil, errors.New("invalid result file")
	}
	f, err := os.Open(path)
	if err != nil {
		return nil, nil, err
	}
	return f, info, nil
}

// Submit makes exactly one paid submission attempt. A durable "sending"
// receipt is committed first. If the process crashes before or after sending,
// the receipt remains blocking: there is no automatic repost.
func (w *Workflow) Submit(ctx context.Context, id string, r Request, confirmedMicroUSD int64) (Job, error) {
	return w.submit(ctx, id, r, confirmedMicroUSD, "")
}
func (w *Workflow) submit(ctx context.Context, id string, r Request, confirmedMicroUSD int64, shot string) (Job, error) {
	if shot != "" && (w.BindShot == nil || !taskIDPattern.MatchString(shot)) {
		return Job{}, errors.New("unsupported shot")
	}
	if w.Client == nil || !taskIDPattern.MatchString(id) {
		return Job{}, errors.New("client and valid local job ID required")
	}
	cost, err := w.Client.quote(ctx, r)
	if err != nil {
		return Job{}, err
	}
	if confirmedMicroUSD != cost || (!w.UnlimitedDailyBudget && w.DailyLimitMicroUSD <= 0) {
		return Job{}, errors.New("exact cost confirmation and configured daily budget required")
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
		if existing.ShotID != shot || existing.RequestHash != hash || existing.Endpoint != w.Client.endpoint {
			return Job{}, errors.New("job ID already used for a different request")
		}
		if shot == "" && w.Client.router && existing.TaskID == "" && !existing.Terminal() && existing.Scope == w.Client.scope() && w.clock().Sub(existing.Created) >= 0 && w.clock().Sub(existing.Created) < 24*time.Hour && existing.EstimatedMicroUSD == confirmedMicroUSD {
			return w.send(ctx, existing, r, false)
		}
		return existing, nil
	} else if !errors.Is(err, os.ErrNotExist) {
		return Job{}, err
	}
	now := w.clock()
	if err := w.checkBudget(now, cost); err != nil {
		return Job{}, err
	}
	j := Job{ShotID: shot, ID: id, Endpoint: w.Client.endpoint, RequestHash: hash, Status: "sending", EstimatedMicroUSD: cost, Created: now, Provider: w.Client.provider(), Model: r.Model}
	if w.Client.router {
		j.Scope = w.Client.scope()
	}
	if shot != "" {
		if err = w.BindShot(ctx, shot, id, r, func() error { return w.save(j) }); err != nil {
			// If the DB commit was uncertain, no provider request was made.
			if _, e := w.read(id); e == nil {
				j.Status = "failed"
				zero := 0.0
				j.ActualCost = &zero
				_ = w.save(j)
			}
			return Job{}, errors.New("unsupported shot")
		}
	} else if err = w.save(j); err != nil {
		return Job{}, err
	}
	return w.send(ctx, j, r, true)
}
func (w *Workflow) send(ctx context.Context, j Job, r Request, initial bool) (Job, error) {
	var reply Response
	var err error
	if w.Client.router {
		reply, err = w.Client.routerSubmit(ctx, j.ID, r)
	} else {
		reply, err = w.Client.Submit(ctx, r)
	}
	if err != nil {
		if w.Client.router && initial && definitiveRouterRejection(err) {
			j.Status = "failed"
			zero := 0.0
			j.ActualCost = &zero
			j.LastError = "Запрос отклонён провайдером до запуска."
			if e := w.save(j); e != nil {
				return j, e
			}
			return j, err
		}
		j.Status = "unknown"
		j.LastError = "Отправка не подтверждена. Проверьте кабинет; не запускайте повторно."
		j.RequestID = reply.RequestID
		if e := w.save(j); e != nil {
			return j, fmt.Errorf("submission unresolved; receipt preserved, save error: %w", e)
		}
		return j, errors.New("submission unresolved; reconcile in Model Studio, do not submit again")
	}
	j.TaskID = reply.Output.TaskID
	j.GenerationID = reply.GenerationID
	j.PollingURL = reply.PollingURL
	j.LastError = ""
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
	var reply Response
	if w.Client.router {
		if j.Scope != w.Client.scope() {
			return j, errors.New("key scope changed")
		}
		reply, err = w.Client.routerPoll(ctx, j)
	} else {
		reply, err = w.Client.Poll(ctx, j.TaskID)
	}
	if err != nil {
		j.LastError = "Не удалось обновить статус. Повторяем только получение статуса."
		if e := w.save(j); e != nil {
			return j, e
		}
		return j, err
	}
	j.LastError = ""
	if reply.ActualCost != nil {
		j.ActualCost = reply.ActualCost
	}
	if reply.GenerationID != "" {
		j.GenerationID = reply.GenerationID
	}
	switch reply.Output.Status {
	case "PENDING":
		j.Status = "pending"
	case "RUNNING":
		j.Status = "running"
	case "FAILED":
		j.Status = "failed"
		j.LastError = "Провайдер завершил задачу с ошибкой. Проверьте кабинет."
	case "CANCELED":
		j.Status = "canceled"
	case "UNKNOWN":
		j.Status = "unknown"
		j.LastError = "Статус задачи неизвестен. Проверьте кабинет; не запускайте повторно."
	case "SUCCEEDED":
		j.Status = "download_pending"
		j.UsageDuration = reply.Usage.Duration
		if err = w.save(j); err != nil {
			return j, err
		}
		if err = w.saveVideo(ctx, j.ID, reply.Output.VideoURL); err != nil {
			j.LastError = "Результат готов, но файл не скачан. Повторяем получение без новой генерации."
			if e := w.save(j); e != nil {
				return j, e
			}
			return j, err
		}
		j.Output = j.ID + ".mp4"
		j.Status = "succeeded"
		if w.Client.router && j.ActualCost == nil {
			j.LastError = "Видео сохранено, но итоговый расход не подтверждён. Нужна сверка."
		}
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

func (w *Workflow) checkBudget(now time.Time, cost int64) error {
	entries, err := os.ReadDir(w.Dir)
	if err != nil {
		return err
	}
	var today int64
	for _, entry := range entries {
		if !strings.HasSuffix(entry.Name(), ".json") {
			continue
		}
		previous, err := w.read(strings.TrimSuffix(entry.Name(), ".json"))
		if err != nil {
			return err
		}
		// One unresolved submission at a time, across all configured workspaces.
		if !previous.Terminal() || (previous.Provider == "openrouter" && previous.Status == "succeeded" && previous.ActualCost == nil) {
			return errors.New("existing unresolved generation; inspect or resume it before submitting")
		}
		if !w.UnlimitedDailyBudget && previous.Created.Format("2006-01-02") == now.Format("2006-01-02") {
			used := previous.EstimatedMicroUSD
			if previous.ActualCost != nil {
				used = max(used, int64(math.Ceil(*previous.ActualCost*1e6)))
			}
			if used > w.DailyLimitMicroUSD-today {
				return errors.New("daily estimate limit reached")
			}
			today += used // conservative: even failed attempts count
		}
	}
	if !w.UnlimitedDailyBudget && cost > w.DailyLimitMicroUSD-today {
		return errors.New("daily estimate limit reached")
	}
	return nil
}
