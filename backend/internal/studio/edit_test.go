package studio

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestEditTree(t *testing.T) {
	s := seed(100, true)
	p := s.Projects[0]
	e := p.Episodes[0]
	h := &e.Shots[0]
	original := h.Selected
	h.Takes = append(h.Takes, Take{ID: "new", File: "2-wide.mp4"}, Take{ID: "voice", File: "voice.mp3"}, Take{ID: "bad", Failed: true}, Take{ID: "pending", Due: 1})
	for _, cmd := range []Command{
		{Action: "renameProject", Parent: p.ID, Name: "  "},
		{Action: "renameEpisode", Parent: "foreign", Episode: e.ID, Name: "Test"},
		{Action: "deleteEpisode", Parent: "foreign", Episode: e.ID},
		{Action: "deleteTake", Parent: e.Shots[1].ID, Take: original},
		{Action: "deleteTake", Parent: h.ID, Take: "pending"},
		{Action: "deleteEpisode", Parent: p.ID, Episode: e.ID},
		{Action: "deleteProject", Parent: p.ID},
	} {
		if _, err := s.apply(cmd, 0); err == nil {
			t.Fatalf("accepted %+v", cmd)
		}
	}
	if _, err := s.apply(Command{Action: "deleteTake", Parent: h.ID, Take: original}, 0); err != nil || h.Selected != "new" || len(h.Takes) != 4 {
		t.Fatal(err, h)
	}
	if _, err := s.apply(Command{Action: "deleteTake", Parent: h.ID, Take: "bad"}, 0); err != nil || h.Selected != "new" {
		t.Fatal(err, h)
	}
}

func TestEditTreePostgres(t *testing.T) {
	if os.Getenv("FRAMEFLOW_INTEGRATION") != "1" {
		t.Skip("make integration")
	}
	ctx := context.Background()
	prefix := "test:" + rand.Text() + ":"
	db := Store{Dir: t.TempDir(), Balance: 100, Delay: time.Hour}
	initial := seed(100, true)
	shot := &initial.Projects[0].Episodes[0].Shots[0]
	extra := shot.Takes[0]
	extra.ID = rand.Text()
	shot.Takes = append(shot.Takes, extra)
	data, err := json.Marshal(initial)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(filepath.Join(db.Dir, "0.json"), data, 0600); err != nil {
		t.Fatal(err)
	}
	if err := db.Connect(ctx, prefix); err != nil {
		t.Fatal(err)
	}
	defer db.Cluster.Close()
	defer db.Cluster.Pool.Exec(ctx, "DELETE FROM studio.profiles WHERE id IN ($1,$2)", prefix+"0", prefix+"1")
	read := func() *State {
		s, _, err := db.Do("0", "", nil)
		if err != nil {
			t.Fatal(err)
		}
		return s
	}
	apply := func(c Command) {
		key := rand.Text()
		for range 2 {
			if _, _, err := db.Do("0", key, &c); err != nil {
				t.Fatal(c, err)
			}
		}
	}
	p := read().Projects[0]
	e := p.Episodes[0]
	h := e.Shots[0]
	apply(Command{Action: "renameProject", Parent: p.ID, Name: " Сезон "})
	apply(Command{Action: "renameEpisode", Parent: p.ID, Episode: e.ID, Name: "Пилот"})
	if got := read().Projects[0]; got.Name != "Сезон" || got.Episodes[0].Name != "Пилот" {
		t.Fatal(got)
	}
	apply(Command{Action: "deleteTake", Parent: h.ID, Take: h.Selected})
	if got := read().shot(h.ID); got.Selected != extra.ID || len(got.Takes) != 1 {
		t.Fatal(got)
	}
	apply(Command{Action: "deleteTake", Parent: h.ID, Take: extra.ID})
	if got := read().shot(h.ID); got.Selected != "" || len(got.Takes) != 0 {
		t.Fatal(got)
	}
	db.Delay = -time.Second
	apply(*runCommand(h.ID))
	queued := read().shot(h.ID).Takes[0]
	if err := db.Cluster.finish(ctx, prefix+"0", queued.ID); err != nil {
		t.Fatal(err)
	}
	for _, item := range p.Episodes[1:] {
		apply(Command{Action: "deleteEpisode", Parent: p.ID, Episode: item.ID})
	}
	apply(Command{Action: "deleteEpisode", Parent: p.ID, Episode: e.ID})
	if got := read().Projects[0].Episodes; got == nil || len(got) != 0 {
		t.Fatal(got)
	}
	apply(Command{Action: "episode", Parent: p.ID, Name: "Возвращение"})
	if got := read().Projects[0].Episodes; len(got) != 1 || got[0].Name != "Возвращение" {
		t.Fatal(got)
	}
	apply(Command{Action: "deleteProject", Parent: p.ID})
	if len(read().Projects) != 0 {
		t.Fatal("deleted project visible")
	}
	apply(Command{Action: "project", Name: "Новый"})
	if len(read().Projects) != 1 {
		t.Fatal("expected new project")
	}
	if _, _, err := db.Do("0", rand.Text(), runCommand(h.ID)); err == nil {
		t.Fatal("deleted shot accepted")
	}
}
