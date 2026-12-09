import { sql } from 'drizzle-orm';
import { db } from './index.ts';
import { listSitePresence, resolveAssignedSiteContext, type SitePresenceEntry } from './site-access.ts';
import type { SiteRole } from '../types/organisation.ts';

export interface OperatorPerformanceEntry {
  assignmentId: number;
  userUid: string;
  email: string;
  displayName: string | null;
  role: SiteRole;
  /** Count of each activity-log type attributed to this person at this site,
   * within the requested date range. This is throughput, not quality - a
   * high visitor count just means they processed a lot of visitors. */
  activityCounts: Record<string, number>;
  /** Only meaningful for guards, who are the only role with roster shifts
   * today. null for supervisors/gatehouse operators rather than a
   * misleading zero. */
  attendance: {
    shiftsScheduled: number;
    shiftsWorked: number;
    noShows: number;
    lateArrivals: number;
    totalLateMinutes: number;
  } | null;
  /** Live, not historical: whether they're currently past the inactivity
   * threshold right now. There is no stored history of past inactivity
   * flags (only the latest heartbeat is kept), so this reflects this
   * instant, not the whole date range. */
  presence: Pick<SitePresenceEntry, 'lastHeartbeatAt' | 'isStale'>;
}

/**
 * Per-operator performance summary for a site over a date range: throughput
 * (from the activity log), attendance/punctuality (from roster shifts, guards
 * only), and current live presence. Supervisor-only, same as presence
 * viewing - this is aggregate information about other people's work, not
 * something every assigned user should be able to pull on each other.
 */
export async function getOperatorPerformanceSummary(
  actorUid: string,
  companyId: number,
  sitePk: number,
  since: Date,
  until: Date
): Promise<OperatorPerformanceEntry[]> {
  const context = await resolveAssignedSiteContext(actorUid, companyId, sitePk, 'presence_view');

  const [presenceList, activityRows, attendanceRows] = await Promise.all([
    listSitePresence(actorUid, companyId, sitePk),
    db.execute<{ actor_uid: string; type: string; count: string }>(sql`
      SELECT actor_uid, type, COUNT(*) AS count
      FROM activity_logs
      WHERE owner_uid = ${context.ownerUid}
        AND site_id = ${context.siteId}
        AND actor_uid IS NOT NULL
        AND created_at >= ${since.toISOString()}::timestamptz
        AND created_at < ${until.toISOString()}::timestamptz
      GROUP BY actor_uid, type
    `),
    db.execute<{
      user_uid: string; shifts_scheduled: string; shifts_worked: string;
      no_shows: string; late_arrivals: string; total_late_seconds: string;
    }>(sql`
      SELECT
        sa.user_uid,
        COUNT(*) AS shifts_scheduled,
        COUNT(*) FILTER (WHERE sh.clocked_in_at IS NOT NULL) AS shifts_worked,
        COUNT(*) FILTER (WHERE sh.status = 'SCHEDULED' AND sh.ends_at < now()) AS no_shows,
        COUNT(*) FILTER (WHERE sh.clocked_in_at IS NOT NULL AND sh.clocked_in_at > sh.starts_at) AS late_arrivals,
        COALESCE(SUM(
          GREATEST(0, EXTRACT(EPOCH FROM (sh.clocked_in_at - sh.starts_at)))
        ) FILTER (WHERE sh.clocked_in_at IS NOT NULL), 0) AS total_late_seconds
      FROM site_assignments sa
      JOIN shifts sh ON sh.assignment_id = sa.id
      WHERE sa.site_pk = ${sitePk}
        AND sa.role = 'guard'
        AND sh.starts_at >= ${since.toISOString()}::timestamptz
        AND sh.starts_at < ${until.toISOString()}::timestamptz
      GROUP BY sa.user_uid
    `),
  ]);

  const activityByUser = new Map<string, Record<string, number>>();
  for (const row of activityRows.rows) {
    const counts = activityByUser.get(row.actor_uid) ?? {};
    counts[row.type] = Number(row.count);
    activityByUser.set(row.actor_uid, counts);
  }

  const attendanceByUser = new Map<string, OperatorPerformanceEntry['attendance']>();
  for (const row of attendanceRows.rows) {
    attendanceByUser.set(row.user_uid, {
      shiftsScheduled: Number(row.shifts_scheduled),
      shiftsWorked: Number(row.shifts_worked),
      noShows: Number(row.no_shows),
      lateArrivals: Number(row.late_arrivals),
      totalLateMinutes: Math.round(Number(row.total_late_seconds) / 60),
    });
  }

  return presenceList.map((entry) => ({
    assignmentId: entry.assignmentId,
    userUid: entry.userUid,
    email: entry.email,
    displayName: entry.displayName,
    role: entry.role,
    activityCounts: activityByUser.get(entry.userUid) ?? {},
    attendance: entry.role === 'guard' ? (attendanceByUser.get(entry.userUid) ?? {
      shiftsScheduled: 0, shiftsWorked: 0, noShows: 0, lateArrivals: 0, totalLateMinutes: 0,
    }) : null,
    presence: { lastHeartbeatAt: entry.lastHeartbeatAt, isStale: entry.isStale },
  }));
}
