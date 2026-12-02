CREATE TABLE guard_card_credentials (
  assignment_id integer PRIMARY KEY REFERENCES site_assignments(id) ON DELETE CASCADE,
  assignment_version text NOT NULL,
  token_hash text NOT NULL UNIQUE
);
--> statement-breakpoint
CREATE TABLE checkpoint_readers (
  id serial PRIMARY KEY,
  site_pk integer NOT NULL REFERENCES sites(pk) ON DELETE CASCADE,
  checkpoint_pk integer NOT NULL REFERENCES checkpoints(pk) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE
);
--> statement-breakpoint
CREATE UNIQUE INDEX checkpoint_readers_site_checkpoint_idx ON checkpoint_readers(site_pk, checkpoint_pk);
