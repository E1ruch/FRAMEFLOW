CREATE TABLE IF NOT EXISTS demo_profiles (
    profile text PRIMARY KEY,
    state jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((state->>'Available')::bigint >= 0),
    CHECK ((state->>'Reserved')::bigint >= 0)
);
