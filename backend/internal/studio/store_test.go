package studio

import (
	"fmt"
	"os"
	"sync"
	"testing"
	"time"
)

func demo(t *testing.T, balance int) (*Store, Project) {
	t.Helper()
	db := &Store{Dir: t.TempDir(), Balance: balance, Delay: time.Hour}
	s, _, err := db.Do("1", "new-series", &Command{Action: "project", Name: "Рассвет"})
	if err != nil {
		t.Fatal(err)
	}
	return db, s.Projects[0]
}
func runCommand(id string) *Command {
	return &Command{Action: "run", Parent: id, Input: Input{Model: "cinema", Prompt: "Тест", Format: "wide"}}
}
func TestIdempotentRun(t *testing.T) {
	db, p := demo(t, 100)
	cmd := runCommand(p.Episodes[0].Shots[0].ID)
	var wg sync.WaitGroup
	for i := 0; i < 20; i++ {
		wg.Go(func() {
			if _, _, err := db.Do("1", "repeat-1", cmd); err != nil {
				t.Error(err)
			}
		})
	}
	wg.Wait()
	s, _, err := db.Do("1", "", nil)
	if err != nil || s.Available != 70 || s.Reserved != 30 || len(s.shot(cmd.Parent).Takes) != 1 {
		t.Fatal(s, err)
	}
	cmd.Input.Prompt = "Изменён"
	if _, _, err = db.Do("1", "repeat-1", cmd); err == nil {
		t.Fatal("key conflict accepted")
	}
	if _, _, err = db.Do("0", "cross-user", cmd); err == nil {
		t.Fatal("foreign shot accessible")
	}
}
func TestConcurrentBalance(t *testing.T) {
	db, p := demo(t, 40)
	e := p.Episodes[0]
	_, id, err := db.Do("1", "more-shots", &Command{Action: "shot", Parent: e.ID})
	if err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	for i, h := range []string{id, e.Shots[0].ID} {
		wg.Go(func() { db.Do("1", fmt.Sprintf("concurrent-%d", i), runCommand(h)) })
	}
	wg.Wait()
	s, _, err := db.Do("1", "", nil)
	if err != nil || s.Available != 10 || s.Reserved != 30 || len(s.Ledger) != 2 {
		t.Fatal(s, err)
	}
}
func TestRecovery(t *testing.T) {
	t.Chdir(t.TempDir())
	for _, ready := range []bool{false, true} {
		db, p := demo(t, 100)
		db.Delay = -time.Second
		if ready {
			os.Mkdir("fixtures", 0700)
			os.WriteFile("fixtures/1-wide.mp4", []byte("demo"), 0600)
		}
		cmd := runCommand(p.Episodes[0].Shots[0].ID)
		_, id, err := db.Do("1", "start-01", cmd)
		if err != nil {
			t.Fatal(err)
		}
		restarted := Store{Dir: db.Dir}
		for i := 0; i < 2; i++ {
			s, replay, err := restarted.Do("1", "start-01", cmd)
			if err != nil || id != replay || len(s.Ledger) != 3 || s.Reserved != 0 || ready != (s.shot(cmd.Parent).Selected == id) || ready && s.Available != 70 || !ready && s.Available != 100 {
				t.Fatal(s, err)
			}
		}
	}
}

func TestImageBatch(t *testing.T) {
	db, p := demo(t, 24)
	cmd := runCommand(p.Episodes[0].Shots[0].ID)
	cmd.Input.Model = "light"
	for _, n := range []int{-1, 5, 10000} {
		cmd.Count = n
		if _, _, err := db.Do("1", "bad-count", cmd); err == nil {
			t.Fatal("invalid batch", n)
		}
	}
	cmd.Count = 4
	for range 2 {
		s, id, err := db.Do("1", "four-images", cmd)
		if err != nil {
			t.Fatal(err)
		}
		takes := s.shot(cmd.Parent).Takes
		if len(takes) != 4 || s.Reserved != 24 || s.Available != 0 || takes[0].ID != id {
			t.Fatal(takes, s.Available, s.Reserved)
		}
	}
	db, p = demo(t, 23)
	cmd.Parent = p.Episodes[0].Shots[0].ID
	if _, _, err := db.Do("1", "too-expensive", cmd); err == nil {
		t.Fatal("accepted partial balance")
	}
	s, _, err := db.Do("1", "", nil)
	if err != nil || s.Available != 23 || s.Reserved != 0 || len(s.shot(cmd.Parent).Takes) != 0 {
		t.Fatal(s, err)
	}
}
