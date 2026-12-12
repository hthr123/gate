import { sql } from 'drizzle-orm';
import { db } from './index.ts';

/** Persist one alert per missed checkpoint deadline across worker runs. */
export async function recordOverduePatrolCheckpoints(now = new Date()): Promise<void> {
  const timestamp = now.toISOString();
  await db.execute(sql`
    WITH coverage AS (
      SELECT sh.owner_uid, sh.site_id, point.checkpoint_id,
             MIN(GREATEST(sh.starts_at, sh.clocked_in_at)) AS coverage_start
      FROM shifts sh
      JOIN guards g ON g.owner_uid = sh.owner_uid AND g.site_id = sh.site_id AND g.guard_id = sh.guard_id
      JOIN sites s ON s.owner_uid = sh.owner_uid AND s.site_id = sh.site_id
      CROSS JOIN LATERAL jsonb_array_elements(s.patrol_routes) AS route(config)
      CROSS JOIN LATERAL jsonb_array_elements_text(
        CASE WHEN jsonb_typeof(route.config->'checkpointIds') = 'array'
          THEN route.config->'checkpointIds' ELSE '[]'::jsonb END
      ) AS point(checkpoint_id)
      WHERE sh.status = 'ACTIVE'
        AND sh.starts_at <= ${timestamp}::timestamptz AND sh.ends_at > ${timestamp}::timestamptz
        AND route.config->>'id' = g.route_id
      GROUP BY sh.owner_uid, sh.site_id, point.checkpoint_id
    ), overdue AS (
      SELECT cp.*, deadline.due_at,
             'patrol-deadline:' || cp.pk::text || ':' || EXTRACT(EPOCH FROM deadline.due_at)::text AS alert_key
      FROM coverage c
      JOIN checkpoints cp ON cp.owner_uid = c.owner_uid AND cp.site_id = c.site_id
        AND cp.checkpoint_id = c.checkpoint_id
      CROSS JOIN LATERAL (
        SELECT GREATEST(c.coverage_start, cp.last_verified_scan_at)
               + cp.interval_sec * INTERVAL '1 second' AS due_at
      ) deadline
      WHERE cp.interval_sec > 0 AND deadline.due_at <= ${timestamp}::timestamptz
        AND NOT EXISTS (
          SELECT 1 FROM push_alerts a WHERE a.owner_uid = cp.owner_uid AND a.alert_id =
            'patrol-deadline:' || cp.pk::text || ':' || EXTRACT(EPOCH FROM deadline.due_at)::text
        )
      ORDER BY deadline.due_at, cp.pk
      LIMIT 100
      FOR UPDATE OF cp SKIP LOCKED
    )
    INSERT INTO push_alerts (
      owner_uid, alert_id, site_id, sensor_code, sensor_type, zone, x, y, severity,
      title, message, detected_at, target_guard_ids, target_guard_callsigns,
      acknowledged_by_callsigns, status, delivery_channel
    )
    SELECT owner_uid, alert_key, site_id, code, 'PATROL', zone, x, y, 'HIGH',
           'Missed patrol checkpoint', label || ' has no verified scan by its patrol deadline.',
           ${timestamp}, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 'ACTIVE', 'IN_APP_ONLY'
    FROM overdue
    ON CONFLICT (owner_uid, alert_id) DO NOTHING
  `);
}
