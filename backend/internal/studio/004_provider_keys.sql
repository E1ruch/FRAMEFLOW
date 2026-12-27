CREATE TABLE IF NOT EXISTS studio.account_provider_keys (
 account_id text PRIMARY KEY REFERENCES studio.accounts(id) ON DELETE CASCADE,
 version text NOT NULL,
 ciphertext bytea NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
