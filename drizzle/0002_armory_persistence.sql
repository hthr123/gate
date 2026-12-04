-- Watchpost Phase 1.1: armory persistence.
-- Additive only; existing workspace and armory prototype data is not rewritten.
CREATE TABLE IF NOT EXISTS armory_weapons (
  pk serial PRIMARY KEY,
  owner_uid text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  weapon_id text NOT NULL,
  site_id text NOT NULL,
  weapon_type text NOT NULL,
  serial_number text NOT NULL,
  assigned_guard_id text,
  assigned_guard_name text,
  ammunition_rounds integer NOT NULL DEFAULT 0,
  magazine_count integer NOT NULL DEFAULT 0,
  condition text NOT NULL,
  issued_at text,
  status text NOT NULL,
  ballistics_verified boolean NOT NULL DEFAULT false,
  notes text,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS armory_weapons_owner_weapon_idx
  ON armory_weapons (owner_uid, weapon_id);
CREATE UNIQUE INDEX IF NOT EXISTS armory_weapons_owner_serial_idx
  ON armory_weapons (owner_uid, serial_number);

CREATE TABLE IF NOT EXISTS armory_handovers (
  pk serial PRIMARY KEY,
  owner_uid text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  handover_id text NOT NULL,
  site_id text NOT NULL,
  shift_name text NOT NULL,
  shift_window text NOT NULL,
  outgoing_armorer text NOT NULL,
  incoming_armorer text NOT NULL,
  weapons_accounted_total integer NOT NULL,
  ammunition_total_rounds integer NOT NULL,
  ballistics_audit_passed boolean NOT NULL,
  logged_at text NOT NULL,
  notes text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS armory_handovers_owner_handover_idx
  ON armory_handovers (owner_uid, handover_id);
