import { sql } from 'drizzle-orm';
import { db } from './index.ts';

/** Open one no-show alert per dated shift occurrence still awaiting attendance. */
export async function recordRosterNoShows(now = new Date()): Promise<void> {
  const timestamp = now.toISOString();
  await db.execute(sql`
    WITH overdue AS (
      SELECT sh.*, 'roster-no-show:' || sh.pk::text || ':' ||
             EXTRACT(EPOCH FROM sh.starts_at)::text AS alert_key
      FROM shifts sh
      JOIN sites s ON s.owner_uid = sh.owner_uid AND s.site_id = sh.site_id
      WHERE sh.status = 'SCHEDULED'
        AND sh.starts_at <= ${timestamp}::timestamptz - INTERVAL '15 minutes'
        AND sh.ends_at > ${timestamp}::timestamptz
        AND NOT EXISTS (
          SELECT 1 FROM push_alerts a
          WHERE a.owner_uid = sh.owner_uid AND a.alert_id =
            'roster-no-show:' || sh.pk::text || ':' || EXTRACT(EPOCH FROM sh.starts_at)::text
        )
      ORDER BY sh.starts_at, sh.pk
      LIMIT 100
      FOR UPDATE OF sh SKIP LOCKED
    )
    INSERT INTO push_alerts (
      owner_uid, alert_id, site_id, sensor_code, sensor_type, zone, x, y, severity,
      title, message, detected_at, target_guard_ids, target_guard_callsigns,
      acknowledged_by_callsigns, status, delivery_channel
    )
    SELECT owner_uid, alert_key, site_id, 'ROSTER', 'ROSTER', post, 0, 0, 'HIGH',
           'Roster no-show', guard_name || ' has no recorded clock-in for ' || post || '.',
           ${timestamp}, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 'ACTIVE', 'IN_APP_ONLY'
    FROM overdue
    ON CONFLICT (owner_uid, alert_id) DO NOTHING
  `);
}
