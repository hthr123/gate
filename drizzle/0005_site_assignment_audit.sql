-- Add administrator attribution to site assignment lifecycle events.
-- Nullable columns preserve all existing assignment rows.
ALTER TABLE site_assignments
  ADD COLUMN IF NOT EXISTS assigned_by_uid text REFERENCES users(uid) ON DELETE SET NULL;
ALTER TABLE site_assignments
  ADD COLUMN IF NOT EXISTS revoked_by_uid text REFERENCES users(uid) ON DELETE SET NULL;
ALTER TABLE site_assignments
  ADD COLUMN IF NOT EXISTS revoked_at timestamp;

CREATE TABLE IF NOT EXISTS site_assignment_events (
  id serial PRIMARY KEY,
  assignment_id integer NOT NULL REFERENCES site_assignments(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('assigned', 'revoked')),
  actor_uid text REFERENCES users(uid) ON DELETE SET NULL,
  target_uid text REFERENCES users(uid) ON DELETE SET NULL,
  role text NOT NULL CHECK (role IN ('site_supervisor', 'guard')),
  occurred_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS site_assignment_events_assignment_time_idx
  ON site_assignment_events (assignment_id, occurred_at DESC);
