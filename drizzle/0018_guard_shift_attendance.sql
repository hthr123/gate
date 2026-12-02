ALTER TABLE shifts
  ADD COLUMN assignment_id integer REFERENCES site_assignments(id) ON DELETE SET NULL,
  ADD COLUMN clocked_in_at timestamptz,
  ADD COLUMN clocked_out_at timestamptz;
