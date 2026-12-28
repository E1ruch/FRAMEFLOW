package studio

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

// QueueVideo reserves a position in the authenticated shot. Only the account
// video worker processes these jobs. Their cost never enters the demo wallet.
func (db *Store) QueueVideo(ctx context.Context, account, shot, id, model, prompt, ratio string, receipt func() error) error {
	format := "wide"
	if ratio == "9:16" || ratio == "3:4" {
		format = "tall"
	}
	return db.queueMedia(ctx, account, shot, id, "video-"+id+".mp4", Input{Model: model, Prompt: prompt, Format: format}, receipt)
}

func (db *Store) QueueSpeech(ctx context.Context, account, shot, id, voice, text, emotion string, receipt func() error) error {
	return db.queueMedia(ctx, account, shot, id, "speech-"+id+".wav", Input{Model: voice, Prompt: text, Format: emotion}, receipt)
}

func (db *Store) queueMedia(ctx context.Context, account, shot, id, file string, input Input, receipt func() error) error {
	profile := db.Cluster.Prefix + "account:" + account
	tx, err := db.Cluster.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var position int
	if _, err = tx.Exec(ctx, "SELECT id FROM studio.profiles WHERE id=$1 FOR UPDATE", profile); err != nil {
		return err
	}
	if err = tx.QueryRow(ctx, `SELECT 1 FROM studio.shots s
 JOIN studio.episodes e ON e.profile=s.profile AND e.id=s.episode_id
 JOIN studio.projects p ON p.profile=e.profile AND p.id=e.project_id
 WHERE s.profile=$1 AND s.id=$2 AND NOT e.deleted AND NOT p.deleted`, profile, shot).Scan(&position); err != nil {
		return err
	}
	if err = tx.QueryRow(ctx, "SELECT COALESCE(MAX(position),-1)+1 FROM studio.jobs WHERE profile=$1 AND shot_id=$2", profile, shot).Scan(&position); err != nil {
		return err
	}
	b := changes{profile: profile}
	b.job(shot, Take{ID: id, File: file, Input: input, Due: time.Now().UnixMilli()}, position, false, 0)
	b.Queue("UPDATE studio.profiles SET revision=revision+1 WHERE id=$1", profile)
	if err = b.flush(ctx, tx); err != nil {
		return err
	}
	if err = receipt(); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// Repeat delivery cannot reselect an older take after a manual selection.
func (db *Store) FinishVideo(ctx context.Context, account, shot, id string, success bool) error {
	profile := db.Cluster.Prefix + "account:" + account
	tx, err := db.Cluster.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, "SELECT id FROM studio.profiles WHERE id=$1 FOR UPDATE", profile); err != nil {
		return err
	}
	status := "failed"
	if success {
		status = "succeeded"
	}
	var file string
	err = tx.QueryRow(ctx, `UPDATE studio.jobs SET status=$4,due_ms=0 WHERE profile=$1 AND shot_id=$2 AND id=$3 AND status='queued' AND sample_file IN ($5,$6) RETURNING sample_file`, profile, shot, id, status, "video-"+id+".mp4", "speech-"+id+".wav").Scan(&file)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	b := changes{profile: profile}
	if success && file == "speech-"+id+".wav" {
		b.Queue("INSERT INTO studio.takes(profile,shot_id,job_id,file_name,selected) VALUES($1,$2,$3,$4,false)", profile, shot, id, file)
	} else if success {
		b.Queue("UPDATE studio.takes SET selected=false WHERE profile=$1 AND shot_id=$2 AND selected", profile, shot)
		b.Queue("INSERT INTO studio.takes(profile,shot_id,job_id,file_name,selected) VALUES($1,$2,$3,$4,true)", profile, shot, id, file)
	}
	b.Queue("UPDATE studio.profiles SET revision=revision+1 WHERE id=$1", profile)
	if err = b.flush(ctx, tx); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
