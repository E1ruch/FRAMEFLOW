ALTER TABLE studio.projects ADD COLUMN IF NOT EXISTS deleted boolean NOT NULL DEFAULT false;
ALTER TABLE studio.episodes ADD COLUMN IF NOT EXISTS deleted boolean NOT NULL DEFAULT false;
ALTER TABLE studio.jobs ADD COLUMN IF NOT EXISTS deleted boolean NOT NULL DEFAULT false;
