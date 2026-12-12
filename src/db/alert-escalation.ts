import { sql } from 'drizzle-orm';
import { db } from './index.ts';

/** Record each overdue critical alert once, including across worker restarts. */
export async function recordOverdueCriticalAlerts(): Promise<void> {
  const timestamp = new Date().toISOString();
  await db.execute(sql`
    WITH overdue AS (
      SELECT a.pk, a.owner_uid, a.site_id, a.title, a.sensor_type
      FROM push_alerts a
      JOIN sites s ON s.owner_uid = a.owner_uid AND s.site_id = a.site_id
      WHERE a.status = 'ACTIVE' AND (a.severity = 'CRITICAL' OR a.sensor_type = 'PATROL')
        AND a.created_at <= LOCALTIMESTAMP - INTERVAL '5 minutes'
        AND NOT EXISTS (
          SELECT 1 FROM activity_logs l
          WHERE l.owner_uid = a.owner_uid
            AND l.log_id = 'alert-escalation:' || a.pk::text
        )
      ORDER BY a.created_at, a.pk
      LIMIT 100
      FOR UPDATE OF a SKIP LOCKED
    )
    INSERT INTO activity_logs (owner_uid, log_id, site_id, timestamp, guard_name, callsign, type, message)
    SELECT owner_uid, 'alert-escalation:' || pk::text, site_id, ${timestamp},
           'Watchpost', 'SYSTEM', 'ALERT', CASE WHEN sensor_type = 'PATROL' THEN 'Patrol alert' ELSE 'Critical alert' END
             || ' unacknowledged for five minutes: ' || title
    FROM overdue
    ON CONFLICT (owner_uid, log_id) DO NOTHING
  `);
}
