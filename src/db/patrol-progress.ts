import { sql } from 'drizzle-orm';
import { db } from './index.ts';

export interface PatrolVisit {
  shiftId: string;
  checkpointId: string;
  verifiedAt: string;
}

/** Return verified checkpoint visits by the linked account during its active shift. */
export async function listActivePatrolVisits(ownerUid: string, siteId: string, now = new Date()) {
  const result = await db.execute<PatrolVisit>(sql`
    SELECT sh.shift_id AS "shiftId", l.verified_checkpoint_id AS "checkpointId",
           MAX(l.timestamp) AS "verifiedAt"
    FROM shifts sh
    JOIN sites s ON s.owner_uid = sh.owner_uid AND s.site_id = sh.site_id
    JOIN site_assignments a ON a.id = sh.assignment_id AND a.site_pk = s.pk
    JOIN activity_logs l ON l.owner_uid = sh.owner_uid AND l.site_id = sh.site_id
      AND l.actor_uid = a.user_uid AND l.verified_checkpoint_id IS NOT NULL
    WHERE sh.owner_uid = ${ownerUid} AND sh.site_id = ${siteId} AND sh.status = 'ACTIVE'
      AND a.status = 'active' AND a.role = 'guard'
      AND sh.starts_at <= ${now.toISOString()}::timestamptz
      AND sh.ends_at > ${now.toISOString()}::timestamptz
      AND l.timestamp >= TO_CHAR(GREATEST(sh.starts_at, sh.clocked_in_at) AT TIME ZONE 'UTC',
          'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      AND l.timestamp <= ${now.toISOString()}
    GROUP BY sh.shift_id, l.verified_checkpoint_id
  `);
  return result.rows;
}
