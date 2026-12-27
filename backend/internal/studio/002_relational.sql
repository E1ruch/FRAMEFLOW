CREATE SCHEMA IF NOT EXISTS studio;

CREATE TABLE IF NOT EXISTS studio.profiles (
    id text PRIMARY KEY,
    revision bigint NOT NULL CHECK (revision >= 0),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS studio.projects (
    profile text REFERENCES studio.profiles ON DELETE CASCADE,
    id text NOT NULL,
    name text NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
    position integer NOT NULL CHECK (position >= 0),
    PRIMARY KEY (profile,id), UNIQUE (profile,position)
);
CREATE TABLE IF NOT EXISTS studio.episodes (
    profile text NOT NULL,
    project_id text NOT NULL,
    id text NOT NULL,
    name text NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
    position integer NOT NULL CHECK (position >= 0),
    PRIMARY KEY (profile,id), UNIQUE (profile,project_id,position),
    FOREIGN KEY (profile,project_id) REFERENCES studio.projects ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS studio.shots (
    profile text NOT NULL,
    episode_id text NOT NULL,
    id text NOT NULL,
    position integer NOT NULL CHECK (position >= 0),
    PRIMARY KEY (profile,id), UNIQUE (profile,episode_id,position),
    FOREIGN KEY (profile,episode_id) REFERENCES studio.episodes ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS studio.jobs (
    profile text NOT NULL,
    shot_id text NOT NULL,
    id text NOT NULL,
    position integer NOT NULL CHECK (position >= 0),
    model text NOT NULL,
    prompt text NOT NULL,
    sample_file text NOT NULL CHECK (sample_file ~ '^[a-zA-Z0-9_-]+[.](jpg|mp4|mp3)$'),
    format text NOT NULL,
    cost bigint NOT NULL CHECK (cost >= 0),
    status text NOT NULL CHECK (status IN ('queued','succeeded','failed')),
    due_ms bigint NOT NULL,
    publish_after timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((status='queued') = (due_ms > 0)),
    PRIMARY KEY (profile,id), UNIQUE (profile,shot_id,position), UNIQUE (profile,shot_id,id),
    FOREIGN KEY (profile,shot_id) REFERENCES studio.shots ON DELETE CASCADE
);
ALTER TABLE studio.jobs ADD COLUMN IF NOT EXISTS batch_slot smallint NOT NULL DEFAULT 0 CHECK(batch_slot BETWEEN 0 AND 3);
CREATE UNIQUE INDEX IF NOT EXISTS active_shot_slot ON studio.jobs(profile,shot_id,batch_slot) WHERE status='queued';
DROP INDEX IF EXISTS studio.active_shot;
CREATE INDEX IF NOT EXISTS jobs_to_publish ON studio.jobs(profile,publish_after) WHERE status='queued';
CREATE TABLE IF NOT EXISTS studio.job_inputs (
    profile text NOT NULL,
    job_id text NOT NULL,
    position integer NOT NULL,
    sample_id integer NOT NULL CHECK (sample_id BETWEEN 1 AND 8),
    PRIMARY KEY (profile,job_id,position),
    FOREIGN KEY (profile,job_id) REFERENCES studio.jobs ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS studio.takes (
    profile text NOT NULL,
    shot_id text NOT NULL,
    job_id text NOT NULL,
    file_name text NOT NULL CHECK (file_name ~ '^[a-zA-Z0-9_-]+[.](jpg|mp4|mp3)$'),
    selected boolean NOT NULL DEFAULT false,
    PRIMARY KEY (profile,job_id),
    FOREIGN KEY (profile,shot_id,job_id) REFERENCES studio.jobs(profile,shot_id,id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS chosen_take ON studio.takes(profile,shot_id) WHERE selected;
CREATE TABLE IF NOT EXISTS studio.wallets (
    profile text PRIMARY KEY REFERENCES studio.profiles ON DELETE CASCADE,
    available bigint NOT NULL CHECK (available >= 0),
    reserved bigint NOT NULL CHECK (reserved >= 0)
);
CREATE TABLE IF NOT EXISTS studio.ledger (
    sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    profile text NOT NULL REFERENCES studio.profiles ON DELETE CASCADE,
    job_id text,
    reason text NOT NULL,
    available_delta bigint NOT NULL,
    reserved_delta bigint NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (profile,job_id) REFERENCES studio.jobs ON DELETE CASCADE,
    CHECK ((job_id IS NULL AND reserved_delta=0 AND available_delta>0) OR
           (job_id IS NOT NULL AND reserved_delta<>0 AND
            (available_delta=-reserved_delta OR (available_delta=0 AND reserved_delta<0))))
);
CREATE INDEX IF NOT EXISTS wallet_history ON studio.ledger(profile,sequence);
CREATE UNIQUE INDEX IF NOT EXISTS one_hold ON studio.ledger(profile,job_id) WHERE reserved_delta>0;
CREATE UNIQUE INDEX IF NOT EXISTS one_resolution ON studio.ledger(profile,job_id) WHERE reserved_delta<0;
CREATE TABLE IF NOT EXISTS studio.receipts (
    profile text REFERENCES studio.profiles ON DELETE CASCADE,
    request_key text NOT NULL,
    request_hash text NOT NULL,
    resource_id text NOT NULL,
    PRIMARY KEY (profile,request_key)
);
