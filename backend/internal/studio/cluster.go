package studio

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
)

//go:embed 001_profiles.sql
var schema string

//go:embed 002_relational.sql
var relational string

//go:embed 003_accounts.sql
var accountSchema string

//go:embed 004_provider_keys.sql
var providerKeySchema string

//go:embed 005_deletion.sql
var deletionSchema string

//go:embed 006_speech.sql
var speechSchema string

type Cluster struct {
	Pool     *pgxpool.Pool
	Sessions *redis.Client
	Prefix   string
}

func (c *Cluster) Close() {
	c.Pool.Close()
	c.Sessions.Close()
}
func (c *Cluster) Check(ctx context.Context) error {
	if err := c.Pool.Ping(ctx); err != nil {
		return err
	}
	return c.Sessions.Ping(ctx).Err()
}

func (db *Store) Connect(ctx context.Context, prefix string) error {
	return db.connect(ctx, prefix, true)
}
func (db *Store) ConnectAccounts(ctx context.Context, prefix string) error {
	return db.connect(ctx, prefix, false)
}
func (db *Store) connect(ctx context.Context, prefix string, legacy bool) error {
	u := url.URL{Scheme: "postgres", Host: "127.0.0.1:" + os.Getenv("PG_PORT"), Path: "/" + os.Getenv("POSTGRES_DB"), User: url.UserPassword(os.Getenv("POSTGRES_USER"), os.Getenv("POSTGRES_PASSWORD")), RawQuery: "sslmode=disable"}
	pool, err := pgxpool.New(ctx, u.String())
	if err != nil {
		return err
	}
	c := &Cluster{Pool: pool, Prefix: prefix, Sessions: redis.NewClient(&redis.Options{Addr: "127.0.0.1:" + os.Getenv("REDIS_PORT"), Password: os.Getenv("REDIS_PASSWORD"), DialTimeout: 2 * time.Second, MaxRetries: -1})}
	db.Cluster = c
	if err = c.Check(ctx); err != nil {
		return err
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(48092026)"); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, schema+";"+relational+";"+accountSchema+";"+providerKeySchema+";"+deletionSchema+";"+speechSchema); err != nil {
		return err
	}
	if !legacy {
		return tx.Commit(ctx)
	}
	for _, user := range []string{"0", "1"} {
		var exists bool
		if err = tx.QueryRow(ctx, "SELECT EXISTS(SELECT FROM studio.profiles WHERE id=$1)", prefix+user).Scan(&exists); err != nil {
			return err
		}
		if exists {
			continue
		}
		var data []byte
		err = tx.QueryRow(ctx, "SELECT state FROM demo_profiles WHERE profile=$1", prefix+user).Scan(&data)
		if errors.Is(err, pgx.ErrNoRows) {
			data, err = os.ReadFile(filepath.Join(db.Dir, user+".json"))
		}
		var s State
		if errors.Is(err, os.ErrNotExist) {
			s = *seed(db.Balance, user == "0")
		} else if err != nil {
			return err
		} else if err = json.Unmarshal(data, &s); err != nil {
			return err
		}
		a, r := 0, 0
		for _, entry := range s.Ledger {
			a += entry.Available
			r += entry.Reserved
		}
		if s.Keys == nil || s.Projects == nil || len(s.Ledger) == 0 || a != s.Available || r != s.Reserved {
			return fmt.Errorf("invalid snapshot for profile %s", user)
		}
		if err = importState(ctx, tx, prefix+user, &s); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}
