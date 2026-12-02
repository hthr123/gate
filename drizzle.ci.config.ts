import { defineConfig } from 'drizzle-kit';

if (process.env.CI !== 'true' || process.env.SQL_HOST !== '127.0.0.1' ||
    process.env.SQL_DB_NAME !== 'watchpost_ci') {
  throw new Error('This configuration is for the disposable CI database.');
}

export default defineConfig({
  schema: './.ci-legacy/src/db/schema.ts',
  dialect: 'postgresql',
  dbCredentials: {
    host: '127.0.0.1',
    database: 'watchpost_ci',
    user: 'watchpost_ci',
    password: process.env.SQL_PASSWORD!,
    ssl: false,
  },
  strict: false,
});
