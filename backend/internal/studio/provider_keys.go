package studio

import "context"

type ProviderKey struct {
	AccountID  string
	Version    string
	Ciphertext []byte
}

func (db *Store) ProviderKey(ctx context.Context, id string) (ProviderKey, error) {
	var k ProviderKey
	e := db.Cluster.Pool.QueryRow(ctx, "SELECT account_id,version,ciphertext FROM studio.account_provider_keys WHERE account_id=$1", id).Scan(&k.AccountID, &k.Version, &k.Ciphertext)
	return k, e
}
func (db *Store) SaveProviderKey(ctx context.Context, k ProviderKey) error {
	_, e := db.Cluster.Pool.Exec(ctx, `INSERT INTO studio.account_provider_keys(account_id,version,ciphertext) VALUES($1,$2,$3)
 ON CONFLICT(account_id) DO UPDATE SET version=excluded.version,ciphertext=excluded.ciphertext,updated_at=now()`, k.AccountID, k.Version, k.Ciphertext)
	return e
}
func (db *Store) DeleteProviderKey(ctx context.Context, id string) error {
	_, e := db.Cluster.Pool.Exec(ctx, "DELETE FROM studio.account_provider_keys WHERE account_id=$1", id)
	return e
}
func (db *Store) ProviderKeyAccounts(ctx context.Context) ([]string, error) {
	rows, e := db.Cluster.Pool.Query(ctx, "SELECT account_id FROM studio.account_provider_keys ORDER BY account_id")
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	ids := []string{}
	for rows.Next() {
		var id string
		if e = rows.Scan(&id); e != nil {
			return nil, e
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}
