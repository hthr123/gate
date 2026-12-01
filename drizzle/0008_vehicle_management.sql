CREATE TABLE IF NOT EXISTS registered_vehicles (
  id serial PRIMARY KEY,
  owner_uid text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  site_id text NOT NULL,
  plate_number text NOT NULL,
  plate_normalized text NOT NULL,
  make text NOT NULL,
  model text NOT NULL,
  colour text NOT NULL,
  registered_owner text NOT NULL,
  organisation text,
  authorised_drivers jsonb NOT NULL DEFAULT '[]'::jsonb,
  photograph_url text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'expired')),
  valid_from timestamp,
  valid_until timestamp,
  notes text,
  created_by_uid text REFERENCES users(uid) ON DELETE SET NULL,
  updated_by_uid text REFERENCES users(uid) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS registered_vehicles_owner_site_plate_idx
  ON registered_vehicles(owner_uid, site_id, plate_normalized);
CREATE INDEX IF NOT EXISTS registered_vehicles_owner_site_status_idx
  ON registered_vehicles(owner_uid, site_id, status);

CREATE TABLE IF NOT EXISTS vehicle_movements (
  id serial PRIMARY KEY,
  owner_uid text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  site_id text NOT NULL,
  vehicle_id integer REFERENCES registered_vehicles(id) ON DELETE SET NULL,
  plate_number text NOT NULL,
  direction text NOT NULL CHECK (direction IN ('entry', 'exit')),
  decision text NOT NULL CHECK (decision IN ('registered', 'temporary_approved', 'denied', 'exit_recorded')),
  driver_name text NOT NULL,
  visitor_name text,
  host_person text,
  purpose text,
  authorised_by_uid text REFERENCES users(uid) ON DELETE SET NULL,
  actor_uid text REFERENCES users(uid) ON DELETE SET NULL,
  occurred_at timestamp NOT NULL DEFAULT now(),
  notes text
);
CREATE INDEX IF NOT EXISTS vehicle_movements_owner_site_time_idx
  ON vehicle_movements(owner_uid, site_id, occurred_at);
