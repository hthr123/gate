-- Migrations run as the admin role (SQL_ADMIN_USER / "postgres"), but the
-- running app connects as a separate, more restricted role
-- (SQL_USER / "watchpost_app"). That role's privileges on existing tables
-- were set up once, outside of any migration, as a one-off grant covering
-- the tables that existed at the time - it does not automatically extend
-- to tables created afterwards. company_member_invites (added in migration
-- 0023, this session) was the first new table since then, and nobody
-- granted the app role access to it, so every query against it failed
-- with "permission denied for table company_member_invites" even though
-- the table itself was created successfully.
--
-- Fix it two ways: grant access to the one table that's missing it now,
-- and set up ALTER DEFAULT PRIVILEGES so every table and sequence the
-- admin role creates from here on is automatically usable by the app
-- role - this bug should not be able to happen again for a future table.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "company_member_invites" TO "watchpost_app";--> statement-breakpoint
GRANT USAGE, SELECT ON SEQUENCE "company_member_invites_id_seq" TO "watchpost_app";--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "watchpost_app";--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT USAGE, SELECT ON SEQUENCES TO "watchpost_app";
