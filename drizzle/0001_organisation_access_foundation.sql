-- Watchpost Phase 1: organisation and access foundation.
-- Additive only: legacy owner_uid workspace access remains intact.
CREATE TABLE IF NOT EXISTS companies (
  id serial PRIMARY KEY,
  name text NOT NULL,
  legal_name text,
  registration_number text,
  default_currency text NOT NULL DEFAULT 'USD',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'archived')),
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS companies_registration_number_idx
  ON companies (registration_number) WHERE registration_number IS NOT NULL;

CREATE TABLE IF NOT EXISTS clients (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  name text NOT NULL,
  legal_name text,
  contact_email text,
  contact_phone text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'archived')),
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS clients_company_name_idx ON clients (company_id, name);
CREATE UNIQUE INDEX IF NOT EXISTS clients_id_company_idx ON clients (id, company_id);

CREATE TABLE IF NOT EXISTS company_memberships (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_uid text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('company_owner', 'system_admin', 'operations_manager', 'area_manager', 'hr_officer', 'finance_officer')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('pending', 'active', 'suspended', 'revoked')),
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now(),
  CONSTRAINT company_memberships_company_user_unique UNIQUE (company_id, user_uid)
);

CREATE TABLE IF NOT EXISTS client_memberships (
  id serial PRIMARY KEY,
  client_id integer NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  user_uid text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('client_admin', 'client_viewer')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('pending', 'active', 'suspended', 'revoked')),
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now(),
  CONSTRAINT client_memberships_client_user_unique UNIQUE (client_id, user_uid)
);

ALTER TABLE sites ADD COLUMN IF NOT EXISTS company_id integer REFERENCES companies(id) ON DELETE RESTRICT;
ALTER TABLE sites ADD COLUMN IF NOT EXISTS client_id integer;
DO $watchpost$ BEGIN
  ALTER TABLE sites ADD CONSTRAINT sites_client_requires_company_check
    CHECK (client_id IS NULL OR company_id IS NOT NULL);
EXCEPTION WHEN duplicate_object THEN NULL;
END $watchpost$;
DO $watchpost$ BEGIN
  ALTER TABLE sites ADD CONSTRAINT sites_client_company_fk
    FOREIGN KEY (client_id, company_id) REFERENCES clients(id, company_id) ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object THEN NULL;
END $watchpost$;
CREATE INDEX IF NOT EXISTS sites_company_client_idx ON sites (company_id, client_id);

CREATE TABLE IF NOT EXISTS site_assignments (
  id serial PRIMARY KEY,
  site_pk integer NOT NULL REFERENCES sites(pk) ON DELETE CASCADE,
  user_uid text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('site_supervisor', 'guard')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('pending', 'active', 'suspended', 'revoked')),
  assigned_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now(),
  CONSTRAINT site_assignments_site_user_unique UNIQUE (site_pk, user_uid)
);
CREATE INDEX IF NOT EXISTS company_memberships_user_status_idx ON company_memberships (user_uid, status);
CREATE INDEX IF NOT EXISTS client_memberships_user_status_idx ON client_memberships (user_uid, status);
CREATE INDEX IF NOT EXISTS site_assignments_user_status_idx ON site_assignments (user_uid, status);


-- Additive armory persistence for authenticated workspaces.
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
