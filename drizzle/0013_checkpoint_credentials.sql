CREATE TABLE IF NOT EXISTS checkpoint_credentials (
  id serial PRIMARY KEY,
  owner_uid text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  site_id text NOT NULL,
  checkpoint_id text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  created_by_uid text REFERENCES users(uid) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  revoked_at timestamp
);
CREATE INDEX IF NOT EXISTS checkpoint_credentials_owner_site_checkpoint_idx
  ON checkpoint_credentials(owner_uid, site_id, checkpoint_id);
