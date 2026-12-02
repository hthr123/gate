ALTER TABLE activity_logs ADD COLUMN verified_checkpoint_id text;
--> statement-breakpoint
CREATE INDEX activity_verified_patrol_idx ON activity_logs (owner_uid, site_id, actor_uid, timestamp)
  WHERE verified_checkpoint_id IS NOT NULL;
