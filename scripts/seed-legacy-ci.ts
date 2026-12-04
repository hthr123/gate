import { createPool } from '../src/db/index.ts';

if (process.env.CI !== 'true' || process.env.SQL_HOST !== '127.0.0.1' ||
    process.env.SQL_DB_NAME !== 'watchpost_ci') {
  throw new Error('This script requires the disposable CI database.');
}

const pool = createPool();
try {
  await pool.query(`
    BEGIN;
    INSERT INTO users (uid, email) VALUES ('legacy-ci-owner', 'legacy@example.test');
    INSERT INTO sites (owner_uid, site_id, name, address, timezone_label,
      buildings, gates, patrol_routes, zone_options)
    VALUES ('legacy-ci-owner', 'legacy-site', 'Legacy CI site', 'Sample address',
      'UTC', '[]', '[]', '[]', '[]');
    INSERT INTO shifts (owner_uid, shift_id, site_id, shift_name, "window", post,
      guard_id, guard_name, callsign, status)
    VALUES ('legacy-ci-owner', 'legacy-shift', 'legacy-site', 'Night', '22:00–06:00',
      'Gate', 'legacy-guard', 'Sample guard', 'G1', 'SCHEDULED');
    INSERT INTO activity_logs (owner_uid, log_id, site_id, timestamp, guard_name,
      callsign, type, message)
    VALUES ('legacy-ci-owner', 'legacy-activity', 'legacy-site', '2026-01-01T00:00:00.000Z',
      'Sample guard', 'G1', 'CHECKPOINT', 'Historical sample checkpoint');
    COMMIT;
  `);
} finally {
  await pool.end();
}
