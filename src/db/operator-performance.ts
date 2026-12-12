import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { PRESENCE_INACTIVITY_THRESHOLD_MS, listSitePresence, resolveAssignedSiteContext, type SitePresenceEntry } from './site-access.ts';
import { companies, companyMemberships } from './schema.ts';
import type { SiteRole } from '../types/organisation.ts';

const COMPANY_ADMIN_ROLES = ['company_owner', 'system_admin', 'operations_manager'] as const;

/** Roles allowed to view the company-wide Control Room (live presence +
 * performance across every site). Includes the admin roles plus the
 * monitoring-only 'dispatcher' role - this function is read-only, so
 * granting dispatcher view access here does not give it any admin rights
 * elsewhere (those checks live in organisations.ts and still exclude it). */
const CONTROL_ROOM_VIEWER_ROLES = [...COMPANY_ADMIN_ROLES, 'dispatcher'] as const;

/** Same admin-membership check used throughout organisations.ts - repeated
 * here rather than imported since it is intentionally a private detail of
 * each module, matching the existing pattern in that file. */
async function requireCompanyAdminRole(actorUid: string, companyId: number): Promise<void> {
  const [membership] = await db
    .select({ id: companyMemberships.id })
    .from(companyMemberships)
    .innerJoin(companies, eq(companyMemberships.companyId, companies.id))
    .where(and(
      eq(companies.status, 'active'),
      eq(companyMemberships.companyId, companyId),
      eq(companyMemberships.userUid, actorUid),
      eq(companyMemberships.status, 'active'),
      inArray(companyMemberships.role, [...CONTROL_ROOM_VIEWER_ROLES]),
    ))
    .limit(1);
  if (!membership) throw new Error('You do not have permission to view this company\'s control room data.');
}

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

export interface CompanyPresenceEntry {
  assignmentId: number;
  siteId: string;
  siteName: string;
  userUid: string;
  email: string;
  displayName: string | null;
  role: SiteRole;
  lastHeartbeatAt: string | null;
  isStale: boolean;
}

/**
 * Company-wide presence, across every site at once - the actual "control
 * room" view. A per-site supervisor only sees their own site, and a small
 * site may have nobody else assigned to notice an inactivity flag at all;
 * this is for head office / operations roles watching everything together.
 */
export async function listCompanyPresence(actorUid: string, companyId: number): Promise<CompanyPresenceEntry[]> {
  await requireCompanyAdminRole(actorUid, companyId);

  const rows = await db.execute<{
    assignment_id: number; site_id: string; site_name: string; user_uid: string;
    email: string; display_name: string | null; role: string; last_heartbeat_at: string | null;
  }>(sql`
    SELECT
      sa.id AS assignment_id, s.site_id, s.name AS site_name, sa.user_uid,
      u.email, u.display_name, sa.role, sa.last_heartbeat_at
    FROM site_assignments sa
    JOIN sites s ON s.pk = sa.site_pk
    JOIN users u ON u.uid = sa.user_uid
    WHERE s.company_id = ${companyId} AND sa.status = 'active'
    ORDER BY sa.last_heartbeat_at ASC NULLS FIRST
  `);

  const now = Date.now();
  return rows.rows.map((row) => {
    const lastHeartbeatAt = row.last_heartbeat_at;
    const ageMs = lastHeartbeatAt ? now - new Date(lastHeartbeatAt).getTime() : Number.POSITIVE_INFINITY;
    return {
      assignmentId: row.assignment_id,
      siteId: row.site_id,
      siteName: row.site_name,
      userUid: row.user_uid,
      email: row.email,
      displayName: row.display_name,
      role: row.role as SiteRole,
      lastHeartbeatAt: lastHeartbeatAt ? new Date(lastHeartbeatAt).toISOString() : null,
      isStale: ageMs > PRESENCE_INACTIVITY_THRESHOLD_MS,
    };
  });
}

export interface CompanyOperatorPerformanceEntry extends OperatorPerformanceEntry {
  siteId: string;
  siteName: string;
}

/**
 * Company-wide version of getOperatorPerformanceSummary: throughput,
 * attendance and live presence for every assigned operator across every
 * site in the company, for a head-office / operations-level audience.
 */
export async function getCompanyOperatorPerformanceSummary(
  actorUid: string,
  companyId: number,
  since: Date,
  until: Date
): Promise<CompanyOperatorPerformanceEntry[]> {
  await requireCompanyAdminRole(actorUid, companyId);

  // Grouped by (user, site) rather than just user: the same person can be
  // assigned to more than one site in a company, and their activity/
  // attendance at one site shouldn't bleed into the figures shown for
  // another site's row.
  const [presenceList, activityRows, attendanceRows] = await Promise.all([
    listCompanyPresence(actorUid, companyId),
    db.execute<{ actor_uid: string; site_id: string; type: string; count: string }>(sql`
      SELECT al.actor_uid, s.site_id, al.type, COUNT(*) AS count
      FROM activity_logs al
      JOIN sites s ON s.owner_uid = al.owner_uid AND s.site_id = al.site_id
      WHERE s.company_id = ${companyId}
        AND al.actor_uid IS NOT NULL
        AND al.created_at >= ${since.toISOString()}::timestamptz
        AND al.created_at < ${until.toISOString()}::timestamptz
      GROUP BY al.actor_uid, s.site_id, al.type
    `),
    db.execute<{
      user_uid: string; site_id: string; shifts_scheduled: string; shifts_worked: string;
      no_shows: string; late_arrivals: string; total_late_seconds: string;
    }>(sql`
      SELECT
        sa.user_uid, s.site_id,
        COUNT(*) AS shifts_scheduled,
        COUNT(*) FILTER (WHERE sh.clocked_in_at IS NOT NULL) AS shifts_worked,
        COUNT(*) FILTER (WHERE sh.status = 'SCHEDULED' AND sh.ends_at < now()) AS no_shows,
        COUNT(*) FILTER (WHERE sh.clocked_in_at IS NOT NULL AND sh.clocked_in_at > sh.starts_at) AS late_arrivals,
        COALESCE(SUM(
          GREATEST(0, EXTRACT(EPOCH FROM (sh.clocked_in_at - sh.starts_at)))
        ) FILTER (WHERE sh.clocked_in_at IS NOT NULL), 0) AS total_late_seconds
      FROM site_assignments sa
      JOIN sites s ON s.pk = sa.site_pk
      JOIN shifts sh ON sh.assignment_id = sa.id
      WHERE s.company_id = ${companyId}
        AND sa.role = 'guard'
        AND sh.starts_at >= ${since.toISOString()}::timestamptz
        AND sh.starts_at < ${until.toISOString()}::timestamptz
      GROUP BY sa.user_uid, s.site_id
    `),
  ]);

  const key = (userUid: string, siteId: string) => `${userUid}::${siteId}`;

  const activityByUserSite = new Map<string, Record<string, number>>();
  for (const row of activityRows.rows) {
    const k = key(row.actor_uid, row.site_id);
    const counts = activityByUserSite.get(k) ?? {};
    counts[row.type] = Number(row.count);
    activityByUserSite.set(k, counts);
  }

  const attendanceByUserSite = new Map<string, OperatorPerformanceEntry['attendance']>();
  for (const row of attendanceRows.rows) {
    attendanceByUserSite.set(key(row.user_uid, row.site_id), {
      shiftsScheduled: Number(row.shifts_scheduled),
      shiftsWorked: Number(row.shifts_worked),
      noShows: Number(row.no_shows),
      lateArrivals: Number(row.late_arrivals),
      totalLateMinutes: Math.round(Number(row.total_late_seconds) / 60),
    });
  }

  return presenceList.map((entry) => {
    const k = key(entry.userUid, entry.siteId);
    return {
      assignmentId: entry.assignmentId,
      siteId: entry.siteId,
      siteName: entry.siteName,
      userUid: entry.userUid,
      email: entry.email,
      displayName: entry.displayName,
      role: entry.role,
      activityCounts: activityByUserSite.get(k) ?? {},
      attendance: entry.role === 'guard' ? (attendanceByUserSite.get(k) ?? {
        shiftsScheduled: 0, shiftsWorked: 0, noShows: 0, lateArrivals: 0, totalLateMinutes: 0,
      }) : null,
      presence: { lastHeartbeatAt: entry.lastHeartbeatAt, isStale: entry.isStale },
    };
  });
}
