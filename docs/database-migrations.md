# Database migrations

Watchpost uses additive PostgreSQL migrations. Never reset or drop an existing database to apply an application update.

## Phase 1 organisation foundation

1. Confirm the target database and take a verified backup.
2. Ensure the runtime has SQL_HOST, SQL_DB_NAME, SQL_USER and SQL_PASSWORD. For migrations, provide SQL_ADMIN_USER and SQL_ADMIN_PASSWORD (or a role with CREATE/ALTER privileges).
3. Review `drizzle/0001_organisation_access_foundation.sql`.
4. Apply it to the intended database with your approved PostgreSQL migration runner, or use `npm run db:migrate` after installing dependencies and confirming the connection.
5. Verify the new tables and nullable site organisation columns before deploying application code that relies on them.

This migration preserves all existing owner_uid data. Existing sites remain unassigned to a company/client until an authorised administrator explicitly maps them. Do not infer or auto-assign company ownership from user accounts.

The migration creates companies, clients, company/client memberships and site assignments. It does not yet switch operational queries to company-wide access; that requires server-side membership checks and a deliberate legacy-workspace migration.
