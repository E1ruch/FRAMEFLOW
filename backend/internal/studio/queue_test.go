package studio

import (
	"context"
	"crypto/rand"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/redis/go-redis/v9"
)

func TestRedisRecovery(t *testing.T) {
	if os.Getenv("FRAMEFLOW_INTEGRATION") != "1" {
		t.Skip("make integration")
	}
	ctx := context.Background()
	prefix := "test:" + rand.Text() + ":"
	dir := t.TempDir()
	t.Chdir(dir)
	db := Store{Dir: dir, Balance: 100, Delay: -time.Second}
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	must(db.Connect(ctx, prefix))
	c := db.Cluster
	defer c.Close()
	defer c.Pool.Exec(ctx, "DELETE FROM studio.profiles WHERE id IN ($1,$2)", prefix+"0", prefix+"1")
	defer c.Sessions.Del(ctx, c.queueKey())
	must(os.Mkdir("fixtures", 0700))
	must(os.WriteFile("fixtures/1-wide.mp4", []byte("sample"), 0600))
	state, _, err := db.Do("1", "new-series", &Command{Action: "project", Name: "Проверка"})
	must(err)
	shot := state.Projects[0].Episodes[0].Shots[0].ID
	_, job, err := db.Do("1", "new-take", runCommand(shot))
	must(err)
	if _, _, err = db.Do("0", "cross-user", runCommand(shot)); err == nil {
		t.Fatal("cross-profile access")
	}
	assertState := func(available, reserved, entries int, selected string) {
		t.Helper()
		state, _, err := db.Do("1", "", nil)
		must(err)
		if state.Available != available || state.Reserved != reserved || len(state.Ledger) != entries || state.shot(shot).Selected != selected {
			t.Fatalf("unexpected state: %+v", state)
		}
	}
	assertState(70, 30, 2, "")
	must(c.publish(ctx))
	n, err := c.Sessions.Del(ctx, c.queueKey()).Result()
	must(err)
	if n != 1 {
		t.Fatal("queue not populated")
	}
	// Advance the PostgreSQL retry clock without waiting five seconds.
	_, err = c.Pool.Exec(ctx, "UPDATE studio.jobs SET publish_after=now() WHERE profile=$1 AND id=$2", prefix+"1", job)
	must(err)
	must(c.publish(ctx))
	now := time.Now()
	claimed, err := lease.Run(ctx, c.Sessions, []string{c.queueKey()}, now.UnixMilli(), now.Add(time.Hour).UnixMilli()).Text()
	must(err)
	if claimed != "1:"+job {
		t.Fatal("unexpected message")
	}
	if ok, err := c.consume(ctx); err != nil || ok {
		t.Fatal("lease ignored", err)
	}
	// Expire the simulated crashed worker's lease.
	enqueue := func() {
		must(c.Sessions.ZAdd(ctx, c.queueKey(), redis.Z{Member: claimed, Score: 1}).Err())
	}
	enqueue()
	var wg sync.WaitGroup
	for range 4 {
		wg.Go(func() {
			if _, err := c.consume(ctx); err != nil {
				t.Error(err)
			}
		})
	}
	wg.Wait()
	assertState(70, 0, 3, job)
	enqueue()
	_, err = c.consume(ctx)
	must(err)
	assertState(70, 0, 3, job)
	// A second take expects a missing file, so release exactly once.
	_, failed, err := db.Do("1", "bad-take", runCommand(shot))
	must(err)
	must(c.publish(ctx))
	_, err = c.consume(ctx)
	must(err)
	must(c.finish(ctx, prefix+"1", failed))
	assertState(70, 0, 5, job)
	state, _, err = db.Do("1", "", nil)
	must(err)
	if !state.shot(shot).Takes[1].Failed {
		t.Fatal("file failure not recorded")
	}
}
