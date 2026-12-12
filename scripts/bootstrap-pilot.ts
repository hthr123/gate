import { readFile } from 'node:fs/promises';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Client } from 'pg';
import { postgresPort } from '../src/db/postgres-port.ts';

const { SQL_HOST, SQL_DB_NAME, SQL_ADMIN_USER, SQL_ADMIN_PASSWORD, WATCHPOST_RUNTIME_PASSWORD } = process.env;
if (process.env.RAILWAY_ENVIRONMENT_NAME !== 'pilot' ||
    process.env.WATCHPOST_BOOTSTRAP_CONFIRM !== 'isolated-sample-pilot' ||
    !SQL_HOST?.endsWith('.railway.internal') || !SQL_DB_NAME ||
    !SQL_ADMIN_USER || !SQL_ADMIN_PASSWORD || !WATCHPOST_RUNTIME_PASSWORD) {
  throw new Error('Expected an isolated Railway pilot and private database configuration.');
}

const client = new Client({
  host: SQL_HOST, port: postgresPort(), database: SQL_DB_NAME,
  user: SQL_ADMIN_USER, password: SQL_ADMIN_PASSWORD, connectionTimeoutMillis: 15_000,
});
try {
  await client.connect();
  await client.query('SELECT pg_advisory_lock(9164831)');
  const { rows: [state] } = await client.query(`
    SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS journal,
           EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public') AS tables
  `);
  if (!state.journal && state.tables) {
    throw new Error('Unjournaled workspace exists. Use the reviewed migration procedure.');
  }
  if (!state.journal) {
    const baseline = await readFile(new URL('../drizzle/bootstrap/legacy-workspace.sql', import.meta.url), 'utf8');
    await client.query('BEGIN');
    try {
      await client.query(baseline);
      await client.query('CREATE SCHEMA IF NOT EXISTS drizzle');
      await client.query(`CREATE TABLE drizzle.__drizzle_migrations (
        id serial PRIMARY KEY, hash text NOT NULL, created_at bigint
      )`);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  }
  await migrate(drizzle(client), { migrationsFolder: './drizzle' });

  await client.query('BEGIN');
  try {
    const { rowCount } = await client.query("SELECT 1 FROM pg_roles WHERE rolname = 'watchpost_app'");
    const verb = rowCount ? 'ALTER' : 'CREATE';
    const { rows: [role] } = await client.query(
      "SELECT format('" + verb + " ROLE watchpost_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD %L', $1::text) AS ddl",
      [WATCHPOST_RUNTIME_PASSWORD],
    );
    await client.query(role.ddl);
    await client.query('GRANT USAGE ON SCHEMA public TO watchpost_app');
    await client.query('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO watchpost_app');
    await client.query('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO watchpost_app');
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
  console.log('Watchpost pilot baseline, migrations, and runtime role are ready.');
} catch (error) {
  const code = (error as { code?: string }).code;
  console.error('Watchpost pilot bootstrap failed' + (code ? ' (PostgreSQL ' + code + ')' : '') + '.');
  process.exitCode = 1;
} finally {
  await client.end();
}
