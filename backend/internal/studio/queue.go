package studio

import (
	"context"
	"errors"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/redis/go-redis/v9"
)

func (c *Cluster) queueKey() string { return "frameflow:" + c.Prefix + "generations" }

// Queued rows are a transactional outbox. Redis contains only the profile
// slot and job ID. Re-publish uncompleted jobs after a lost Redis write.
func (c *Cluster) publish(ctx context.Context) error {
	rows, err := c.Pool.Query(ctx, `SELECT profile,id,due_ms FROM studio.jobs
 WHERE profile IN ($1,$2) AND status='queued' AND publish_after<=now()
 ORDER BY publish_after LIMIT 128`, c.Prefix+"0", c.Prefix+"1")
	if err != nil {
		return err
	}
	type record struct {
		Profile, ID string
		Due         int64
	}
	batch, err := pgx.CollectRows(rows, pgx.RowToStructByPos[record])
	if err != nil {
		return err
	}
	if len(batch) == 0 {
		return nil
	}
	pipeline := c.Sessions.Pipeline()
	updates := &pgx.Batch{}
	for _, j := range batch {
		member := strings.TrimPrefix(j.Profile, c.Prefix) + ":" + j.ID
		pipeline.ZAddNX(ctx, c.queueKey(), redis.Z{Score: float64(j.Due), Member: member})
		updates.Queue("UPDATE studio.jobs SET publish_after=now()+interval '5 seconds' WHERE profile=$1 AND id=$2 AND status='queued'", j.Profile, j.ID)
	}
	if _, err = pipeline.Exec(ctx); err != nil {
		return err
	}
	return c.Pool.SendBatch(ctx, updates).Close()
}

// Claim by moving the score forward. A crash before acknowledgement
// makes the same message visible again when the lease expires.
var lease = redis.NewScript(`
local row=redis.call('ZRANGEBYSCORE',KEYS[1],'-inf',ARGV[1],'LIMIT',0,1)
if #row==0 then return '' end
redis.call('ZADD',KEYS[1],ARGV[2],row[1])
return row[1]`)

func (c *Cluster) consume(ctx context.Context) (bool, error) {
	now := time.Now()
	member, err := lease.Run(ctx, c.Sessions, []string{c.queueKey()}, now.UnixMilli(), now.Add(10*time.Second).UnixMilli()).Text()
	if err != nil || member == "" {
		return false, err
	}
	slot, id, valid := strings.Cut(member, ":")
	if valid && (slot == "0" || slot == "1") {
		if err = c.finish(ctx, c.Prefix+slot, id); err != nil {
			return true, err
		}
	}
	return true, c.Sessions.ZRem(ctx, c.queueKey(), member).Err()
}
func (c *Cluster) finish(ctx context.Context, profile, id string) error {
	tx, err := c.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, "SELECT id FROM studio.profiles WHERE id=$1 FOR UPDATE", profile); err != nil {
		return err
	}
	var shot, file string
	var cost int
	var due int64
	err = tx.QueryRow(ctx, `SELECT shot_id,sample_file,cost,due_ms FROM studio.jobs
 WHERE profile=$1 AND id=$2 AND status='queued' FOR UPDATE`, profile, id).Scan(&shot, &file, &cost, &due)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if due > time.Now().UnixMilli() {
		return errors.New("job not due")
	}
	b := changes{profile: profile}
	resolution := Entry{"Генерация", id, 0, -cost}
	status := "succeeded"
	info, err := os.Stat(filepath.Join("fixtures", file))
	if err != nil || !info.Mode().IsRegular() || info.Size() == 0 {
		status = "failed"
		resolution.Reason = "Возврат"
		resolution.Available = cost
	} else {
		b.Queue(`INSERT INTO studio.takes(profile,shot_id,job_id,file_name,selected)
 VALUES($1,$2,$3,$4,NOT EXISTS(SELECT FROM studio.takes WHERE profile=$1 AND shot_id=$2 AND selected))`, profile, shot, id, file)
	}
	b.Queue("UPDATE studio.jobs SET status=$3,due_ms=0 WHERE profile=$1 AND id=$2", profile, id, status)
	b.Queue("UPDATE studio.wallets SET available=available+$2,reserved=reserved-$3 WHERE profile=$1", profile, resolution.Available, cost)
	b.entry(resolution)
	b.Queue("UPDATE studio.profiles SET revision=revision+1 WHERE id=$1", profile)
	if err = b.flush(ctx, tx); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (c *Cluster) heartbeat() string { return "frameflow:" + c.Prefix + "worker" }
func (c *Cluster) WorkerReady(ctx context.Context) bool {
	n, err := c.Sessions.Exists(ctx, c.heartbeat()).Result()
	return err == nil && n > 0
}
func (c *Cluster) Work(ctx context.Context) {
	ticker := time.NewTicker(200 * time.Millisecond)
	defer ticker.Stop()
	nextBeat := time.Time{}
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
		err := func() error {
			batch, cancel := context.WithTimeout(ctx, 4*time.Second)
			defer cancel()
			if err := c.publish(batch); err != nil {
				return fmt.Errorf("publish: %w", err)
			}
			for range 16 {
				ok, err := c.consume(batch)
				if err != nil {
					return err
				}
				if !ok {
					break
				}
			}
			if time.Now().After(nextBeat) {
				if err := c.Sessions.Set(batch, c.heartbeat(), strconv.Itoa(os.Getpid()), 15*time.Second).Err(); err != nil {
					return err
				}
				nextBeat = time.Now().Add(4 * time.Second)
			}
			return nil
		}()
		if err != nil && ctx.Err() == nil {
			log.Printf("generation queue: %v", err)
			select {
			case <-ctx.Done():
				return
			case <-time.After(time.Second):
			}
		}
	}
}
