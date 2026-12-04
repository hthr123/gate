import { and, eq, gte, isNotNull, isNull, or } from 'drizzle-orm';
import { db } from './index.ts';
import { activityLogs, shifts, siteAssignments } from './schema.ts';
import type { AssignedSiteContext } from './site-access.ts';

type AttendanceSite = Pick<AssignedSiteContext, 'ownerUid' | 'sitePk' | 'siteId'>;

const siteShift = (site: AttendanceSite) => and(
  eq(shifts.ownerUid, site.ownerUid), eq(shifts.siteId, site.siteId),
);
const activeGuard = (site: AttendanceSite, uid: string) => and(
  eq(siteAssignments.sitePk, site.sitePk), eq(siteAssignments.userUid, uid),
  eq(siteAssignments.role, 'guard'), eq(siteAssignments.status, 'active'),
);

export async function linkRosterGuard(site: AttendanceSite, shiftId: string, guardUid: string) {
  return db.transaction(async tx => {
    const [assignment] = await tx.select({ id: siteAssignments.id }).from(siteAssignments)
      .where(activeGuard(site, guardUid)).for('share');
    if (!assignment) return false;
    const [shift] = await tx.update(shifts).set({ assignmentId: assignment.id })
      .where(and(siteShift(site), eq(shifts.shiftId, shiftId), eq(shifts.status, 'SCHEDULED'),
        isNotNull(shifts.startsAt), isNotNull(shifts.endsAt), isNull(shifts.clockedInAt)))
      .returning({ id: shifts.shiftId });
    return !!shift;
  });
}

export async function listMyRosterShifts(site: AttendanceSite, actorUid: string, now = new Date()) {
  return db.select({
    id: shifts.shiftId, post: shifts.post, startsAt: shifts.startsAt, endsAt: shifts.endsAt,
    status: shifts.status, clockedInAt: shifts.clockedInAt, clockedOutAt: shifts.clockedOutAt,
  }).from(shifts).innerJoin(siteAssignments, eq(shifts.assignmentId, siteAssignments.id))
    .where(and(siteShift(site), activeGuard(site, actorUid),
      or(gte(shifts.endsAt, now), and(eq(shifts.status, 'ACTIVE'), isNotNull(shifts.clockedInAt)))))
    .orderBy(shifts.startsAt).limit(50);
}

export async function recordGuardAttendance(
  site: AttendanceSite, actorUid: string, shiftId: string, action: 'in' | 'out', now = new Date(), clientTime?: Date,
) {
  return db.transaction(async tx => {
    const [assignment] = await tx.select({ id: siteAssignments.id }).from(siteAssignments)
      .where(activeGuard(site, actorUid)).for('share');
    if (!assignment) return null;

    const [shift] = await tx.select().from(shifts).where(and(siteShift(site),
      eq(shifts.shiftId, shiftId), eq(shifts.assignmentId, assignment.id))).for('update');
    if (!shift) return null;

    const existing = action === 'in' ? shift.clockedInAt : shift.clockedOutAt;
    if (existing) return existing;
    const claimed = clientTime?.getTime() ?? now.getTime();
    if (!Number.isFinite(claimed) || claimed < now.getTime() - 86_400_000 ||
        claimed > now.getTime() + 60_000) return null;
    const occurredAt = new Date(Math.min(claimed, now.getTime()));
    if (action === 'in') {
      if (shift.status !== 'SCHEDULED' || !shift.startsAt || !shift.endsAt ||
          occurredAt.getTime() < shift.startsAt.getTime() - 15 * 60_000 || occurredAt >= shift.endsAt) return null;
    } else if (shift.status !== 'ACTIVE' || !shift.clockedInAt || occurredAt < shift.clockedInAt) {
      return null;
    }

    await tx.update(shifts).set(action === 'in'
      ? { status: 'ACTIVE', clockedInAt: occurredAt }
      : { status: 'COMPLETED', clockedOutAt: occurredAt }
    ).where(eq(shifts.pk, shift.pk));
    await tx.insert(activityLogs).values({
      ownerUid: site.ownerUid, actorUid, logId: `roster-attendance:${shift.pk}:${action}`,
      siteId: site.siteId, timestamp: occurredAt.toISOString(), guardName: shift.guardName,
      callsign: shift.callsign, type: 'DISPATCH',
      message: clientTime
        ? `Guard clocked ${action} for ${shift.post} using phone-reported time. Received ${now.toISOString()}.`
        : `Guard clocked ${action} for ${shift.post}.`,
    });
    return occurredAt;
  });
}
