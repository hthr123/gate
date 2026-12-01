ALTER TABLE visitor_logs
  ADD COLUMN IF NOT EXISTS reception_contact_name text,
  ADD COLUMN IF NOT EXISTS reception_confirmed_at timestamp;
