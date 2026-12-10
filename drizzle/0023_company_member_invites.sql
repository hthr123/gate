CREATE TABLE "company_member_invites" (
	"id" serial PRIMARY KEY NOT NULL,
	"company_id" integer NOT NULL,
	"email" text NOT NULL,
	"display_name" text,
	"role" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"token_hash" text NOT NULL,
	"invited_by_uid" text,
	"invited_at" timestamp DEFAULT now() NOT NULL,
	"accepted_at" timestamp with time zone,
	"accepted_uid" text,
	CONSTRAINT "company_member_invites_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "company_member_invites_status_check" CHECK ("company_member_invites"."status" IN ('pending', 'accepted', 'revoked')),
	CONSTRAINT "company_member_invites_role_check" CHECK ("company_member_invites"."role" IN ('system_admin', 'operations_manager', 'area_manager', 'hr_officer', 'finance_officer'))
);
--> statement-breakpoint
ALTER TABLE "company_member_invites" ADD CONSTRAINT "company_member_invites_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_member_invites" ADD CONSTRAINT "company_member_invites_invited_by_uid_users_uid_fk" FOREIGN KEY ("invited_by_uid") REFERENCES "public"."users"("uid") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_member_invites" ADD CONSTRAINT "company_member_invites_accepted_uid_users_uid_fk" FOREIGN KEY ("accepted_uid") REFERENCES "public"."users"("uid") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "company_member_invites_company_email_pending_idx" ON "company_member_invites" USING btree ("company_id",lower("email")) WHERE "company_member_invites"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "company_member_invites_company_idx" ON "company_member_invites" USING btree ("company_id");
