CREATE TABLE IF NOT EXISTS studio.accounts (
 id text PRIMARY KEY,
 profile text NOT NULL UNIQUE REFERENCES studio.profiles(id),
 username text NOT NULL,
 username_key text NOT NULL UNIQUE,
 email text NOT NULL UNIQUE,
 password_hash text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
