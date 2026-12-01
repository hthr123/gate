-- Add administrator attribution to site assignment lifecycle events.
-- Nullable columns preserve all existing assignment rows.
ALTER TABLE site_assignments
  ADD COLUMN IF NOT EXISTS assigned_by_uid text REFERENCES users(uid) ON DELETE SET NULL;
ALTER TABLE site_assignments
  ADD COLUMN IF NOT EXISTS revoked_by_uid text REFERENCES users(uid) ON DELETE SET NULL;
ALTER TABLE site_assignments
  ADD COLUMN IF NOT EXISTS revoked_at timestamp;
