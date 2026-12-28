package studio

import (
	"context"
	"fmt"
	"maps"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// A write batch is scoped to the same transaction as the command receipt.
type changes struct {
	pgx.Batch
	profile string
}

func (b *changes) flush(ctx context.Context, tx pgx.Tx) error {
	return tx.SendBatch(ctx, &b.Batch).Close()
}
func (b *changes) project(p Project, i int) {
	b.Queue("INSERT INTO studio.projects(profile,id,name,position) VALUES($1,$2,$3,$4)", b.profile, p.ID, p.Name, i)
	for j, e := range p.Episodes {
		b.episode(p.ID, e, j)
	}
}
func (b *changes) episode(project string, e Episode, i int) {
	b.Queue("INSERT INTO studio.episodes(profile,project_id,id,name,position) VALUES($1,$2,$3,$4,$5)", b.profile, project, e.ID, e.Name, i)
	for j, h := range e.Shots {
		b.shot(e.ID, h, j)
	}
}
func (b *changes) shot(ep string, h Shot, i int) {
	b.Queue("INSERT INTO studio.shots(profile,episode_id,id,position) VALUES($1,$2,$3,$4)", b.profile, ep, h.ID, i)
	for j, t := range h.Takes {
		b.job(h.ID, t, j, t.ID == h.Selected, 0)
	}
}
func (b *changes) job(shot string, t Take, i int, selected bool, slot int) {
	status := "queued"
	if t.Failed {
		status = "failed"
	} else if t.Due == 0 {
		status = "succeeded"
	}
	b.Queue(`INSERT INTO studio.jobs(profile,shot_id,id,position,model,prompt,format,sample_file,cost,status,due_ms,batch_slot)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, b.profile, shot, t.ID, i, t.Input.Model, t.Input.Prompt, t.Input.Format, t.File, t.Cost, status, t.Due, slot)
	for j, n := range t.Input.Refs {
		b.Queue("INSERT INTO studio.job_inputs(profile,job_id,position,sample_id) VALUES($1,$2,$3,$4)", b.profile, t.ID, j, n)
	}
	if status == "succeeded" {
		b.Queue("INSERT INTO studio.takes(profile,shot_id,job_id,file_name,selected) VALUES($1,$2,$3,$4,$5)", b.profile, shot, t.ID, t.File, selected)
	}
}
func (b *changes) entry(e Entry) {
	b.Queue("INSERT INTO studio.ledger(profile,job_id,reason,available_delta,reserved_delta) VALUES($1,NULLIF($2,''),$3,$4,$5)", b.profile, e.Resource, e.Reason, e.Available, e.Reserved)
}
func (b *changes) receipt(k string, r Receipt) {
	b.Queue("INSERT INTO studio.receipts(profile,request_key,request_hash,resource_id) VALUES($1,$2,$3,$4)", b.profile, k, r.Hash, r.ID)
}
func importState(ctx context.Context, tx pgx.Tx, profile string, s *State) error {
	b := changes{profile: profile}
	b.Queue("INSERT INTO studio.profiles(id,revision) VALUES($1,$2)", profile, s.Revision)
	b.Queue("INSERT INTO studio.wallets(profile,available,reserved) VALUES($1,$2,$3)", profile, s.Available, s.Reserved)
	for i, p := range s.Projects {
		b.project(p, i)
	}
	for _, e := range s.Ledger {
		b.entry(e)
	}
	for key, r := range s.Keys {
		b.receipt(key, r)
	}
	return b.flush(ctx, tx)
}

// The client still consumes a complete tree. Reads use a consistent snapshot.
// Only the requested idempotency key is fetched.
func load(ctx context.Context, tx pgx.Tx, profile, key string) (*State, error) {
	s := &State{Projects: []Project{}, Keys: map[string]Receipt{}}
	err := tx.QueryRow(ctx, `SELECT revision,available,reserved FROM studio.profiles p
 JOIN studio.wallets w ON w.profile=p.id WHERE p.id=$1`, profile).Scan(&s.Revision, &s.Available, &s.Reserved)
	if err != nil {
		return nil, err
	}
	if key != "" {
		var r Receipt
		err = tx.QueryRow(ctx, "SELECT request_hash,resource_id FROM studio.receipts WHERE profile=$1 AND request_key=$2", profile, key).Scan(&r.Hash, &r.ID)
		if err == nil {
			s.Keys[key] = r
		} else if err != pgx.ErrNoRows {
			return nil, err
		}
	}
	rows, err := tx.Query(ctx, `SELECT p.id,p.name,COALESCE(e.id,''),COALESCE(e.name,''),COALESCE(h.id,'') FROM studio.projects p
 LEFT JOIN studio.episodes e ON NOT e.deleted AND e.profile=p.profile AND e.project_id=p.id
 LEFT JOIN studio.shots h ON h.profile=e.profile AND h.episode_id=e.id
 WHERE p.profile=$1 AND NOT p.deleted ORDER BY p.position,e.position,h.position`, profile)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var pid, pname, eid, ename, hid string
		if err = rows.Scan(&pid, &pname, &eid, &ename, &hid); err != nil {
			return nil, err
		}
		if len(s.Projects) == 0 || s.Projects[len(s.Projects)-1].ID != pid {
			s.Projects = append(s.Projects, Project{ID: pid, Name: pname, Episodes: []Episode{}})
		}
		p := &s.Projects[len(s.Projects)-1]
		if eid == "" {
			continue
		}
		if len(p.Episodes) == 0 || p.Episodes[len(p.Episodes)-1].ID != eid {
			p.Episodes = append(p.Episodes, Episode{ID: eid, Name: ename})
		}
		e := &p.Episodes[len(p.Episodes)-1]
		e.Shots = append(e.Shots, Shot{ID: hid, Takes: []Take{}})
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	shots := map[string]*Shot{}
	for _, p := range s.Projects {
		for _, e := range p.Episodes {
			for i, h := range e.Shots {
				shots[h.ID] = &e.Shots[i]
			}
		}
	}
	rows, err = tx.Query(ctx, `SELECT j.shot_id,j.id,COALESCE(t.file_name,j.sample_file),j.cost,j.due_ms,j.status='failed',COALESCE(t.selected,false),
 j.model,j.prompt,j.format,ARRAY(SELECT sample_id FROM studio.job_inputs WHERE profile=j.profile AND job_id=j.id ORDER BY position)
 FROM studio.jobs j LEFT JOIN studio.takes t ON t.profile=j.profile AND t.job_id=j.id WHERE j.profile=$1 AND NOT j.deleted AND j.shot_id=ANY($2) ORDER BY j.shot_id,j.position`, profile, slices.Collect(maps.Keys(shots)))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var t Take
		var shot string
		var selected bool
		if err = rows.Scan(&shot, &t.ID, &t.File, &t.Cost, &t.Due, &t.Failed, &selected, &t.Input.Model, &t.Input.Prompt, &t.Input.Format, &t.Input.Refs); err != nil {
			return nil, err
		}
		if t.File == "video-"+t.ID+".mp4" || t.File == "speech-"+t.ID+".wav" {
			t.VideoStatus = "succeeded"
			if t.Failed {
				t.VideoStatus = "failed"
			} else if t.Due > 0 {
				t.VideoStatus = "sending"
			}
		}
		h := shots[shot]
		if h == nil {
			return nil, fmt.Errorf("unknown shot %s", shot)
		}
		h.Takes = append(h.Takes, t)
		if selected {
			h.Selected = t.ID
		}
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	rows, err = tx.Query(ctx, "SELECT reason,coalesce(job_id,''),available_delta,reserved_delta FROM studio.ledger WHERE profile=$1 ORDER BY sequence", profile)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var e Entry
		if err = rows.Scan(&e.Reason, &e.Resource, &e.Available, &e.Reserved); err != nil {
			return nil, err
		}
		s.Ledger = append(s.Ledger, e)
	}
	return s, rows.Err()
}

func (db *Store) postgres(user, key string, cmd *Command) (*State, string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	profile := db.Cluster.Prefix + user
	options := pgx.TxOptions{}
	if cmd == nil {
		options = pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}
	}
	tx, err := db.Cluster.Pool.BeginTx(ctx, options)
	if err != nil {
		return nil, "", err
	}
	defer tx.Rollback(ctx)
	if cmd != nil {
		if _, err = tx.Exec(ctx, "SELECT id FROM studio.profiles WHERE id=$1 FOR UPDATE", profile); err != nil {
			return nil, "", err
		}
	}
	s, err := load(ctx, tx, profile, key)
	if err != nil {
		return nil, "", err
	}
	result, modified, err := db.execute(s, key, cmd)
	if err != nil {
		return nil, "", err
	}
	if modified {
		b := changes{profile: profile}
		// Deleted rows retain their positions for history and ledger references.
		var position int
		switch cmd.Action {
		case "project":
			err = tx.QueryRow(ctx, "SELECT COALESCE(MAX(position),-1)+1 FROM studio.projects WHERE profile=$1", profile).Scan(&position)
		case "episode":
			err = tx.QueryRow(ctx, "SELECT COALESCE(MAX(position),-1)+1 FROM studio.episodes WHERE profile=$1 AND project_id=$2", profile, cmd.Parent).Scan(&position)
		case "run":
			err = tx.QueryRow(ctx, "SELECT COALESCE(MAX(position),-1)+1 FROM studio.jobs WHERE profile=$1 AND shot_id=$2", profile, cmd.Parent).Scan(&position)
		}
		if err != nil {
			return nil, "", err
		}
		switch cmd.Action {
		case "renameProject":
			b.Queue("UPDATE studio.projects SET name=$3 WHERE profile=$1 AND id=$2", profile, result, strings.TrimSpace(cmd.Name))
		case "renameEpisode":
			b.Queue("UPDATE studio.episodes SET name=$3 WHERE profile=$1 AND id=$2", profile, result, strings.TrimSpace(cmd.Name))
		case "deleteProject":
			b.Queue("UPDATE studio.projects SET deleted=true WHERE profile=$1 AND id=$2", profile, result)
		case "deleteEpisode":
			b.Queue("UPDATE studio.episodes SET deleted=true WHERE profile=$1 AND id=$2", profile, result)
		case "deleteTake":
			b.Queue("UPDATE studio.jobs SET deleted=true WHERE profile=$1 AND id=$2", profile, result)
			b.Queue("UPDATE studio.takes SET selected=false WHERE profile=$1 AND job_id=$2", profile, result)
			if selected := s.shot(cmd.Parent).Selected; selected != "" {
				b.Queue("UPDATE studio.takes SET selected=true WHERE profile=$1 AND job_id=$2", profile, selected)
			}
		case "project":
			i := len(s.Projects) - 1
			b.project(s.Projects[i], position)
		case "episode", "shot":
			for _, p := range s.Projects {
				if cmd.Action == "episode" && p.ID == cmd.Parent {
					i := len(p.Episodes) - 1
					b.episode(p.ID, p.Episodes[i], position)
				}
				if cmd.Action == "shot" {
					for _, e := range p.Episodes {
						if e.ID == cmd.Parent {
							i := len(e.Shots) - 1
							b.shot(e.ID, e.Shots[i], i)
						}
					}
				}
			}
		case "select":
			b.Queue("UPDATE studio.takes SET selected=false WHERE profile=$1 AND shot_id=$2 AND selected", profile, cmd.Parent)
			b.Queue("UPDATE studio.takes SET selected=true WHERE profile=$1 AND job_id=$2", profile, result)
		case "run":
			h := s.shot(cmd.Parent)
			count := max(1, cmd.Count)
			for slot := 0; slot < count; slot++ {
				i := len(h.Takes) - count + slot
				b.job(h.ID, h.Takes[i], position+slot, false, slot)
				b.entry(s.Ledger[len(s.Ledger)-count+slot])
			}
			b.Queue("UPDATE studio.wallets SET available=$2,reserved=$3 WHERE profile=$1", profile, s.Available, s.Reserved)
		}
		b.receipt(key, s.Keys[key])
		s.Revision++
		b.Queue("UPDATE studio.profiles SET revision=revision+1 WHERE id=$1", profile)
		if err = b.flush(ctx, tx); err != nil {
			return nil, "", err
		}
	}
	if err = tx.Commit(ctx); err != nil {
		return nil, "", err
	}
	s.Keys = nil
	return s, result, nil
}
