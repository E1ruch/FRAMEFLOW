package studio

import (
	"context"
	"crypto/rand"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

type Account struct {
	ID           string `json:"id"`
	Username     string `json:"username"`
	Email        string `json:"email"`
	PasswordHash string `json:"-"`
}

var ErrDuplicateAccount = errors.New("account already exists")

func (db *Store) CreateAccount(ctx context.Context, username, key, email, hash string) (Account, error) {
	a := Account{ID: rand.Text(), Username: username, Email: email, PasswordHash: hash}
	tx, e := db.Cluster.Pool.Begin(ctx)
	if e != nil {
		return Account{}, e
	}
	defer tx.Rollback(ctx)
	profile := db.Cluster.Prefix + "account:" + a.ID
	if _, e = tx.Exec(ctx, "INSERT INTO studio.profiles (id,revision) VALUES($1,0)", profile); e != nil {
		return Account{}, e
	}
	if _, e = tx.Exec(ctx, "INSERT INTO studio.wallets(profile,available,reserved) VALUES($1,0,0)", profile); e != nil {
		return Account{}, e
	}
	if _, e = tx.Exec(ctx, "INSERT INTO studio.accounts(id,profile,username,username_key,email,password_hash) VALUES($1,$2,$3,$4,$5,$6)", a.ID, profile, username, key, email, hash); e != nil {
		var pg *pgconn.PgError
		if errors.As(e, &pg) && pg.Code == "23505" {
			return Account{}, ErrDuplicateAccount
		}
		return Account{}, e
	}
	if e = tx.Commit(ctx); e != nil {
		return Account{}, e
	}
	return a, nil
}
func (db *Store) AccountByEmail(ctx context.Context, email string) (Account, error) {
	return db.account(ctx, "email", email)
}
func (db *Store) AccountByID(ctx context.Context, id string) (Account, error) {
	return db.account(ctx, "id", id)
}
func (db *Store) account(ctx context.Context, field, value string) (Account, error) {
	var a Account
	query := "SELECT id,username,email,password_hash FROM studio.accounts WHERE " + field + "=$1 AND profile=$2||id"
	e := db.Cluster.Pool.QueryRow(ctx, query, value, db.Cluster.Prefix+"account:").Scan(&a.ID, &a.Username, &a.Email, &a.PasswordHash)
	if errors.Is(e, pgx.ErrNoRows) {
		return Account{}, pgx.ErrNoRows
	}
	return a, e
}
