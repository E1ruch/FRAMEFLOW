package studio

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

type Model struct {
	ID, Name, Kind string
	Price          int
}

var ImageRatios = map[string]image.Point{"1:1": {1, 1}, "3:4": {3, 4}, "4:3": {4, 3}, "16:9": {16, 9}, "9:16": {9, 16}}

var Models = []Model{{"cinema", "Cinema Pro", "video", 30}, {"fast", "Motion Fast", "video", 15}, {"image", "Frame Pro", "image", 12}, {"light", "Sketch Fast", "image", 6}, {"voice", "Милена", "voice", 5}}

type Input struct {
	Model, Prompt, Format string
	Refs                  []int
}
type Take struct {
	VideoStatus string `json:",omitempty"`
	ID, File    string
	Input       Input
	Cost        int
	Due         int64
	Failed      bool
}
type Shot struct {
	ID, Selected string
	Takes        []Take
}
type Episode struct {
	ID, Name string
	Shots    []Shot
}
type Project struct {
	ID, Name string
	Episodes []Episode
}
type Entry struct {
	Reason, Resource    string
	Available, Reserved int
}
type Receipt struct{ Hash, ID string }
type State struct {
	Projects            []Project
	Available, Reserved int
	Ledger              []Entry
	Keys                map[string]Receipt
	Revision            int
}
type Command struct {
	Episode                    string `json:"Episode,omitempty"`
	Count                      int    `json:"Count,omitempty"`
	Action, Parent, Name, Take string
	Input                      Input
}
type Store struct {
	Cluster *Cluster
	mu      sync.Mutex
	Dir     string
	Balance int
	Delay   time.Duration
}

func id() string                  { return rand.Text() }
func episode(name string) Episode { return Episode{id(), name, []Shot{{ID: id(), Takes: []Take{}}}} }
func project(name string) Project { return Project{id(), name, []Episode{episode("Серия 1")}} }
func (s *State) post(reason, ref string, a, r int) {
	s.Available += a
	s.Reserved += r
	s.Ledger = append(s.Ledger, Entry{reason, ref, a, r})
}
func seed(balance int, demo bool) *State {
	s := &State{Keys: map[string]Receipt{}, Projects: []Project{}}
	s.post("Стартовые токены", "", balance, 0)
	if !demo {
		return s
	}
	p := project("Неоновый след")
	p.Episodes = nil
	prompts := []string{"", "Девушка в красной куртке оборачивается на шум. Неон отражается в каплях дождя, крупный план, камера медленно приближается.", "Девушка идёт по узкой улице. Мокрый асфальт отражает неон.", "Мужчина в чёрном плаще следит за ней из тени.", "Чёрный автомобиль уходит в поворот.", "Ночной город с высоты птичьего полёта.", "Чип мерцает на ладони.", "В глазах отражаются огни города.", "Девушка смотрит на город с крыши."}
	for i, order := range [][]int{{5, 2, 1, 3, 6, 4, 8}, {7, 3, 4}, {8, 2}} {
		e := Episode{ID: id(), Name: fmt.Sprintf("Серия %d", i+1)}
		for _, k := range order {
			t := Take{ID: id(), File: fmt.Sprintf("%d-wide.mp4", k), Input: Input{"cinema", prompts[k], "wide", []int{k}}}
			e.Shots = append(e.Shots, Shot{id(), t.ID, []Take{t}})
		}
		p.Episodes = append(p.Episodes, e)
	}
	s.Projects = []Project{p}
	return s
}
func (s *State) shot(k string) *Shot {
	for _, p := range s.Projects {
		for _, e := range p.Episodes {
			for i := range e.Shots {
				if e.Shots[i].ID == k {
					return &e.Shots[i]
				}
			}
		}
	}
	return nil
}

var errGenerating = errors.New("Дождитесь завершения генерации перед удалением")

func checkIdle(episodes []Episode) error {
	for _, e := range episodes {
		for _, h := range e.Shots {
			for _, t := range h.Takes {
				if t.Due != 0 {
					return errGenerating
				}
			}
		}
	}
	return nil
}

func (s *State) apply(c Command, delay time.Duration) (string, error) {
	missing := errors.New("Объект не найден")
	name := strings.TrimSpace(c.Name)
	if c.Action == "project" || c.Action == "episode" || c.Action == "renameEpisode" || c.Action == "renameProject" {
		if name == "" || utf8.RuneCountInString(name) > 100 {
			return "", errors.New("Введите название до 100 символов")
		}
	}
	switch c.Action {
	case "renameProject", "deleteProject", "renameEpisode", "deleteEpisode":
		for i, p := range s.Projects {
			if p.ID != c.Parent {
				continue
			}
			switch c.Action {
			case "renameProject":
				s.Projects[i].Name = name
				return p.ID, nil
			case "deleteProject":
				if err := checkIdle(p.Episodes); err != nil {
					return "", err
				}
				s.Projects = slices.Delete(s.Projects, i, i+1)
				return p.ID, nil
			}
			for j, e := range p.Episodes {
				if e.ID != c.Episode {
					continue
				}
				if c.Action == "renameEpisode" {
					p.Episodes[j].Name = name
				} else {
					if err := checkIdle(p.Episodes[j : j+1]); err != nil {
						return "", err
					}
					s.Projects[i].Episodes = slices.Delete(p.Episodes, j, j+1)
				}
				return e.ID, nil
			}
		}
	case "deleteTake":
		h := s.shot(c.Parent)
		if h == nil {
			return "", missing
		}
		for i, t := range h.Takes {
			if t.ID != c.Take {
				continue
			}
			if t.Due != 0 {
				return "", errGenerating
			}
			h.Takes = slices.Delete(h.Takes, i, i+1)
			if h.Selected == t.ID {
				h.Selected = ""
				for _, other := range h.Takes {
					if other.Due == 0 && !other.Failed && !strings.HasSuffix(other.File, ".mp3") && !strings.HasSuffix(other.File, ".wav") {
						h.Selected = other.ID
					}
				}
			}
			return t.ID, nil
		}
	case "project":
		p := project(name)
		s.Projects = append(s.Projects, p)
		return p.ID, nil
	case "episode":
		for i, p := range s.Projects {
			if p.ID == c.Parent {
				e := episode(name)
				s.Projects[i].Episodes = append(p.Episodes, e)
				return e.ID, nil
			}
		}
	case "shot":
		for _, p := range s.Projects {
			for j, e := range p.Episodes {
				if e.ID == c.Parent {
					h := Shot{ID: id(), Takes: []Take{}}
					p.Episodes[j].Shots = append(e.Shots, h)
					return h.ID, nil
				}
			}
		}
	case "select", "run":
		h := s.shot(c.Parent)
		if h == nil {
			return "", missing
		}
		for _, t := range h.Takes {
			if c.Action == "select" && t.ID == c.Take && t.Due == 0 && !t.Failed && !strings.HasSuffix(t.File, ".wav") {
				h.Selected = t.ID
				return t.ID, nil
			}
			if c.Action == "run" && t.Due > 0 {
				return "", errors.New("Кадр уже в работе")
			}
		}
		if c.Action == "select" {
			return "", missing
		}
		v := c.Input
		if strings.TrimSpace(v.Prompt) == "" || utf8.RuneCountInString(v.Prompt) > 4000 || len(v.Refs) > 8 {
			return "", errors.New("Проверьте описание и материалы")
		}
		for _, n := range v.Refs {
			if n < 1 || n > 8 {
				return "", missing
			}
		}
		for _, m := range Models {
			if m.ID == v.Model {
				count := c.Count
				if count == 0 {
					count = 1
				}
				if count < 1 || count > 4 || (count > 1 && m.Kind != "image") {
					return "", errors.New("Проверьте количество картинок")
				}
				if s.Available < m.Price*count {
					return "", errors.New("Недостаточно тестовых токенов")
				}
				_, ratio := ImageRatios[v.Format]
				if v.Format != "wide" && v.Format != "tall" && !(m.Kind == "image" && ratio) {
					if m.Kind == "image" {
						return "", errors.New("Выберите пропорции картинки в меню «Формат»")
					}
					return "", errors.New("Выберите горизонтальный или вертикальный формат в редакторе кадра")
				}
				first := len(h.Takes)
				due := time.Now().Add(delay).UnixMilli()
				for i := 0; i < count; i++ {
					n := len(h.Takes)%8 + 1
					if len(v.Refs) > 0 {
						n = (v.Refs[0]-1+i)%8 + 1
					}
					f := fmt.Sprintf("%d-%s.mp4", n, v.Format)
					if m.Kind == "image" {
						f = fmt.Sprintf("%d.jpg", n)
					} else if m.Kind == "voice" {
						f = "voice.mp3"
					}
					t := Take{ID: id(), File: f, Input: v, Cost: m.Price, Due: due}
					s.post("Резерв", t.ID, -m.Price, m.Price)
					h.Takes = append(h.Takes, t)
				}
				return h.Takes[first].ID, nil
			}
		}
	}
	return "", missing
}
func (s *State) settle() bool {
	if s.Reserved == 0 {
		return false
	}
	changed := false
	for _, p := range s.Projects {
		for _, e := range p.Episodes {
			for j := range e.Shots {
				h := &e.Shots[j]
				for i := range h.Takes {
					t := &h.Takes[i]
					if t.Due > 0 && t.Due <= time.Now().UnixMilli() {
						changed = true
						t.Due = 0
						if _, err := os.Stat(filepath.Join("fixtures", t.File)); err != nil {
							t.Failed = true
							s.post("Возврат", t.ID, t.Cost, -t.Cost)
						} else {
							s.post("Генерация", t.ID, 0, -t.Cost)
							if h.Selected == "" {
								h.Selected = t.ID
							}
						}
					}
				}
			}
		}
	}
	return changed
}

// One local API process. Read a fresh snapshot so a failed write cannot leak changes.
func (db *Store) Do(user, key string, c *Command) (*State, string, error) {
	if db.Cluster != nil {
		return db.postgres(user, key, c)
	}
	db.mu.Lock()
	defer db.mu.Unlock()
	path := filepath.Join(db.Dir, user+".json")
	data, err := os.ReadFile(path)
	var s *State
	changed := false
	if errors.Is(err, os.ErrNotExist) {
		s = seed(db.Balance, user == "0")
		changed = true
	} else if err != nil {
		return nil, "", err
	} else if err = json.Unmarshal(data, &s); err != nil {
		return nil, "", err
	}
	result, modified, err := db.execute(s, key, c)
	if err != nil {
		return nil, "", err
	}
	if changed || modified {

		s.Revision++
		b, err := json.Marshal(s)
		if err != nil {
			return nil, "", err
		}
		if err = os.WriteFile(path+".tmp", b, 0600); err != nil {
			return nil, "", err
		}
		if err = os.Rename(path+".tmp", path); err != nil {
			return nil, "", err
		}
	}
	s.Keys = nil
	return s, result, nil
}

func (db *Store) execute(s *State, key string, c *Command) (string, bool, error) {
	var err error
	changed := false
	if db.Cluster == nil && s.settle() {
		changed = true
	}
	result := ""
	if c != nil {
		if len(key) < 8 || len(key) > 100 {
			return "", false, errors.New("Неверный ключ повтора")
		}
		b, _ := json.Marshal(c)
		hash := fmt.Sprintf("%x", sha256.Sum256(b))
		if rec, ok := s.Keys[key]; ok {
			if rec.Hash != hash {
				return "", false, errors.New("Ключ уже использован для другой команды")
			}
			result = rec.ID
		} else {
			result, err = s.apply(*c, db.Delay)
			if err != nil {
				return "", false, err
			}
			s.Keys[key] = Receipt{hash, result}
			changed = true
		}
	}
	return result, changed, nil
}
