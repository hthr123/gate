ALTER TABLE shifts ADD COLUMN starts_at timestamptz, ADD COLUMN ends_at timestamptz;
--> statement-breakpoint
CREATE INDEX shifts_status_starts_idx ON shifts (status, starts_at);
