package studio

import (
	"context"
	"crypto/rand"
	"os"
	"sync"
	"testing"
	"time"
)

func TestCluster(t *testing.T) {
	if os.Getenv("FRAMEFLOW_INTEGRATION") != "1" {
		t.Skip("make integration")
	}
	ctx := context.Background()
	prefix := "test:" + rand.Text() + ":"
	dir := t.TempDir()
	original := Store{Dir: dir, Balance: 100}
	before, _, err := original.Do("0", "", nil)
	if err != nil {
		t.Fatal(err)
	}
	db := Store{Dir: dir, Balance: 100, Delay: time.Hour}
	if err = db.Connect(ctx, prefix); err != nil {
		t.Fatal(err)
	}
	defer db.Cluster.Close()
	defer db.Cluster.Pool.Exec(ctx, "DELETE FROM studio.profiles WHERE id IN ($1,$2)", prefix+"0", prefix+"1")
	id := before.Projects[0].Episodes[0].Shots[0].ID
	cmd := runCommand(id)
	var wg sync.WaitGroup
	for i := 0; i < 20; i++ {
		wg.Go(func() {
			if _, _, err := db.Do("0", "replay-test", cmd); err != nil {
				t.Error(err)
			}
		})
	}
	wg.Wait()
	second := Store{Dir: dir}
	if err = second.Connect(ctx, prefix); err != nil {
		t.Fatal(err)
	}
	defer second.Cluster.Close()
	after, _, err := second.Do("0", "", nil)
	if err != nil || after.Available != 70 || after.Reserved != 30 || len(after.shot(id).Takes) != 2 {
		t.Fatalf("invalid state after reconnect %v", err)
	}
	key := "frameflow:" + prefix + "session"
	if err = db.Cluster.Sessions.Set(ctx, key, 1, time.Minute).Err(); err != nil {
		t.Fatal(err)
	}
	defer db.Cluster.Sessions.Del(ctx, key)
	if v, err := second.Cluster.Sessions.Get(ctx, key).Int(); err != nil || v != 1 {
		t.Fatal(v, err)
	}
}
