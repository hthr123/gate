-- Add a dedicated least-privilege role for fixed gatehouse/reception operators.
-- Existing assignments remain unchanged; no operational data is migrated.
ALTER TABLE site_assignments DROP CONSTRAINT IF EXISTS site_assignments_role_check;
ALTER TABLE site_assignments ADD CONSTRAINT site_assignments_role_check
  CHECK (role IN ('site_supervisor', 'guard', 'gatehouse_operator'));
ALTER TABLE site_assignment_events DROP CONSTRAINT IF EXISTS site_assignment_events_role_check;
ALTER TABLE site_assignment_events ADD CONSTRAINT site_assignment_events_role_check
  CHECK (role IN ('site_supervisor', 'guard', 'gatehouse_operator'));
