-- Add actor attribution to operational activity logs.
-- Nullable so all legacy activity rows remain valid.
ALTER TABLE activity_logs
  ADD COLUMN IF NOT EXISTS actor_uid text REFERENCES users(uid) ON DELETE SET NULL;

UPDATE activity_logs
SET actor_uid = owner_uid
WHERE actor_uid IS NULL;
