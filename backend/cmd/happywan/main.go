// Local owner-only CLI. It is not started by make dev and does not read .env.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"frameflow/internal/happywan"
)

func readBounded(path string, max int64) ([]byte, error) {
	info, err := os.Stat(path)
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() || info.Size() > max {
		return nil, errors.New("invalid or oversized input file")
	}
	return os.ReadFile(path)
}
func show(value any) { b, _ := json.MarshalIndent(value, "", "  "); fmt.Println(string(b)) }

func run() error {
	action := flag.String("action", "quote", "quote | submit | inspect | wait")
	region := flag.String("region", "eu-central-1", "region matching your workspace")
	dir := flag.String("dir", "../.local/happywan", "private local job journal (use the same directory for all jobs)")
	id := flag.String("id", "", "unique local job ID")
	promptPath := flag.String("prompt-file", "", "UTF-8 prompt file")
	mediaPath := flag.String("media-file", "", "optional JSON array of HTTPS image references")
	ratio := flag.String("ratio", "9:16", "aspect ratio")
	resolution := flag.String("resolution", "720P", "480P | 720P | 1080P")
	duration := flag.Int("duration", 5, "2–45 seconds")
	audio := flag.Bool("audio", true, "generate audio")
	confirmed := flag.Int64("confirm-microusd", 0, "exact estimated cost from quote; required for submit")
	flag.Parse()
	if flag.NArg() != 0 {
		return errors.New("unexpected positional arguments")
	}
	workflow := &happywan.Workflow{Dir: *dir}
	if *action == "inspect" {
		j, err := workflow.Inspect(*id)
		if err != nil {
			return err
		}
		show(j)
		return nil
	}
	var request happywan.Request
	if *action == "quote" || *action == "submit" {
		var prompt string
		if *action == "quote" && *promptPath == "" {
			prompt = "Cost estimate"
		} else {
			if *promptPath == "" {
				return errors.New("prompt-file is required")
			}
			data, err := readBounded(*promptPath, 64<<10)
			if err != nil {
				return err
			}
			prompt = string(data)
		}
		var media []happywan.Media
		if *mediaPath != "" {
			data, err := readBounded(*mediaPath, 128<<10)
			if err != nil {
				return err
			}
			if err = json.Unmarshal(data, &media); err != nil {
				return errors.New("invalid media JSON")
			}
		}
		request = happywan.NewRequest(prompt, *ratio, *resolution, *duration, *audio, media)
		cost, err := happywan.Quote(*region, request)
		if err != nil {
			return err
		}
		if *action == "quote" {
			show(map[string]any{"estimated_micro_usd": cost, "estimated_usd": fmt.Sprintf("%d.%06d", cost/1_000_000, cost%1_000_000), "model": happywan.Model, "region": *region, "duration": *duration, "resolution": *resolution})
			return nil
		}
		if *confirmed != cost {
			return fmt.Errorf("submit requires -confirm-microusd %d (quote first)", cost)
		}
	} else if *action != "wait" {
		return errors.New("unknown action")
	}
	// No default network mode. Enabling this independent local tool does not
	// make the web demo capable of spending money.
	if os.Getenv("FRAMEFLOW_HAPPYWAN_ENABLE") != "1" {
		return errors.New("live HappyWan disabled; explicit FRAMEFLOW_HAPPYWAN_ENABLE=1 required")
	}
	c, err := happywan.NewClient(os.Getenv("HAPPYWAN_WORKSPACE_ID"), *region, os.Getenv("DASHSCOPE_API_KEY"))
	if err != nil {
		return err
	}
	workflow.Client = c
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if *action == "submit" {
		limit, err := strconv.ParseInt(strings.TrimSpace(os.Getenv("HAPPYWAN_DAILY_LIMIT_MICROUSD")), 10, 64)
		if err != nil || limit <= 0 {
			return errors.New("positive HAPPYWAN_DAILY_LIMIT_MICROUSD required")
		}
		workflow.DailyLimitMicroUSD = limit
		job, err := workflow.Submit(ctx, *id, request, *confirmed)
		if job.ID != "" {
			show(job)
		}
		return err
	}
	// Poll only an already-created task. Ctrl+C is safe; re-run wait to resume.
	for {
		job, err := workflow.Advance(ctx, *id)
		if job.ID != "" {
			show(job)
		}
		if err != nil {
			return err
		}
		if job.Terminal() {
			if job.Status != "succeeded" {
				return fmt.Errorf("task ended: %s", job.Status)
			}
			return nil
		}
		if job.Status == "unknown" {
			return errors.New("task status unknown; reconcile in Model Studio")
		}
		select {
		case <-ctx.Done():
			return errors.New("interrupted; resume with wait, never submit again")
		case <-time.After(happywan.PollInterval):
		}
	}
}
func main() {
	if err := run(); err != nil {
		log.Print(err)
		os.Exit(1)
	}
}
