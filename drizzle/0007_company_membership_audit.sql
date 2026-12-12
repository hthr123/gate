CREATE TABLE IF NOT EXISTS company_membership_events (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  membership_id integer REFERENCES company_memberships(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('assigned', 'revoked')),
  actor_uid text REFERENCES users(uid) ON DELETE SET NULL,
  target_uid text REFERENCES users(uid) ON DELETE SET NULL,
  role text NOT NULL CHECK (role IN ('company_owner', 'system_admin', 'operations_manager', 'area_manager', 'hr_officer', 'finance_officer')),
  occurred_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS company_membership_events_company_time_idx
  ON company_membership_events(company_id, occurred_at);
