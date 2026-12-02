# Database migrations

Watchpost uses additive PostgreSQL migrations. Never reset or drop an existing database to apply an application update.

## Phase 1 organisation foundation

1. Confirm the target database and take a verified backup.
2. Ensure the runtime has SQL_HOST, SQL_DB_NAME, SQL_USER and SQL_PASSWORD. For migrations, provide SQL_ADMIN_USER and SQL_ADMIN_PASSWORD (or a role with CREATE/ALTER privileges).
3. Review `drizzle/0001_organisation_access_foundation.sql`.
4. Apply it to the intended database with `npm run db:migrate` after verifying the connection and migration file.
5. Verify the new tables and nullable site organisation columns before deploying application code that relies on them.

This migration preserves all existing owner_uid data. Existing sites remain unassigned to a company/client until an authorised administrator explicitly maps them. Do not infer or auto-assign company ownership from user accounts.

The migration creates companies, clients, company/client memberships and site assignments. Company creation and client management service functions are in `src/db/organisations.ts`; they use the authenticated Firebase UID supplied by server code, not a user ID from the request body.

This phase does not switch existing operational queries to company-wide access. Do not expose these service functions through public routes until route-level authentication, input validation, authorisation, audit logging and tenant-scoped site validation are in place.

## Armory persistence migration

The armory inventory and handover tables are introduced separately in `drizzle/0002_armory_persistence.sql`. Keep migration files immutable after they have been shared or applied; future schema changes must use a new numbered migration.

The visitor and pass-down tables already existed in the application schema. This release adds owner-scoped hydration and write operations for those tables without changing their existing structure. Armory persistence adds two new tables and owner-scoped indexes; it does not import demo weapons into authenticated accounts.

When preparing a development database, review both numbered migrations and apply them in journal order. Do not run migrations against production until a backed-up development database has been migrated and verified.

## Configurable company currencies

The currency configuration is introduced additively in `0003_company_currencies.sql`. Existing companies receive their current `default_currency` as their initial enabled currency; no financial or operational records are rewritten. `0004_company_currency_default_constraint.sql` enforces at most one default currency per company at the database level.

Company administrators can enable or disable supported currency codes and select one default currency through the authenticated organisation API. Disabled currency rows are retained rather than deleted so prior configuration can be audited.

## Site assignment audit migration

The additive migration `0005_site_assignment_audit.sql` adds nullable administrator attribution columns to `site_assignments` and creates `site_assignment_events`. Existing assignment rows remain valid; historical events begin recording only after the migration and application code are deployed. The event table stores assignment/revocation action, actor UID, target UID, role and timestamp. Event history is retained when an assignment is revoked; deleting the underlying site/assignment removes its dependent events by foreign-key cascade.

Before applying migrations, run `bun run db:check` (or `npm run db:check`) to validate the Drizzle migration journal. CI also runs this check. This validates migration metadata only; it does not replace a backed-up development database migration and integration test.

## Operational activity actor migration

The additive migration `0006_activity_actor_audit.sql` adds a nullable `activity_logs.actor_uid` reference and backfills existing activity rows with their current `owner_uid`. New owner-scoped activity writes record the authenticated actor UID. This separates record ownership from the person who performed an action, which is required before assigned users can safely write shared-site activity.


## Company membership audit migration

The additive migration `0007_company_membership_audit.sql` creates append-only company membership lifecycle events. It records who added/reactivated or revoked a company member, the target UID, assigned role and timestamp. Existing memberships are not rewritten; events begin when the new membership administration endpoints are used. Revoking a membership retains the membership row and event history.

## Railway private PostgreSQL

Use an isolated sample-data environment for pilot rehearsal. Set these
references on the application service, substituting the actual private
PostgreSQL service name for `Postgres`.

| Application variable | Railway reference |
| --- | --- |
| `SQL_HOST` | `${{Postgres.RAILWAY_PRIVATE_DOMAIN}}` |
| `SQL_PORT` | The PostgreSQL service's internal listening port (normally `5432`) |
| `SQL_DB_NAME` | `${{Postgres.PGDATABASE}}` |

Provide `SQL_USER` and `SQL_PASSWORD` as sealed variables for the runtime
role. Supply `SQL_ADMIN_USER` and `SQL_ADMIN_PASSWORD` only to the migration
job. Run migrations from inside the same Railway environment so the job can
reach the private hostname. Check the target database identity and backup
before running the migration command. Keep the sample preview separate from
authenticated workspace data.


## Upgrade rehearsal

The first numbered migration assumes the pre-Phase 1 workspace tables already
exist. For a fresh pilot database, establish that baseline first. The
PostgreSQL CI job uses the legacy schema pinned in the workflow, inserts a
sample workspace, runs the release migration chain twice, then checks the
retained records and exercises the current application operations.

For an existing installation, rehearse the upgrade on a backed-up copy of the
actual target. Compare its migration journal and schema with the rehearsed
baseline before running `bun run db:migrate`. Schema push is used only to
initialize the empty disposable CI database. The release upgrade uses the
numbered migrations.
