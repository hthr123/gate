ALTER TABLE guards ADD COLUMN card_uid text;
--> statement-breakpoint
CREATE UNIQUE INDEX guards_owner_card_uid_idx ON guards (owner_uid, card_uid);
