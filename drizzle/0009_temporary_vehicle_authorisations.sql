CREATE TABLE IF NOT EXISTS temporary_vehicle_authorisations (
  id serial PRIMARY KEY,
  owner_uid text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  site_id text NOT NULL,
  plate_number text NOT NULL,
  plate_normalized text NOT NULL,
  driver_name text NOT NULL,
  visitor_name text,
  host_person text NOT NULL,
  purpose text NOT NULL,
  reception_contact_name text NOT NULL,
  approval_method text NOT NULL DEFAULT 'phone' CHECK (approval_method IN ('phone', 'digital')),
  approved_by_uid text REFERENCES users(uid) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked', 'used', 'expired')),
  valid_from timestamp NOT NULL DEFAULT now(),
  valid_until timestamp NOT NULL,
  entries_allowed integer NOT NULL DEFAULT 1 CHECK (entries_allowed BETWEEN 1 AND 10),
  entries_used integer NOT NULL DEFAULT 0 CHECK (entries_used >= 0 AND entries_used <= entries_allowed),
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS temporary_vehicle_auth_owner_site_plate_idx
  ON temporary_vehicle_authorisations(owner_uid, site_id, plate_normalized, status);
