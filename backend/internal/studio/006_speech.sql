DO $$
BEGIN
 IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='studio.jobs'::regclass AND conname='jobs_media_file_check') THEN
  ALTER TABLE studio.jobs DROP CONSTRAINT jobs_sample_file_check,
    ADD CONSTRAINT jobs_media_file_check CHECK (sample_file ~ '^[a-zA-Z0-9_-]+[.](jpg|mp4|mp3|wav)$');
  ALTER TABLE studio.takes DROP CONSTRAINT takes_file_name_check,
    ADD CONSTRAINT takes_media_file_check CHECK (file_name ~ '^[a-zA-Z0-9_-]+[.](jpg|mp4|mp3|wav)$');
 END IF;
END $$;
