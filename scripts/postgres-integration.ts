import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { findRecentPilotGuardAccount, getOrCreateUser } from '../src/db/users.ts';
import { createPool, db } from '../src/db/index.ts';
import { recordOverdueCriticalAlerts } from '../src/db/alert-escalation.ts';
import { activityLogs, checkpoints, companies, guards, pushAlerts, shifts, siteAssignments, sites, users } from '../src/db/schema.ts';
import { linkRosterGuard, listMyRosterShifts, recordGuardAttendance } from '../src/db/shift-attendance.ts';
import { listActivePatrolVisits } from '../src/db/patrol-progress.ts';
import { recordOverduePatrolCheckpoints } from '../src/db/patrol-deadlines.ts';
import { recordRosterNoShows } from '../src/db/roster-no-shows.ts';
import { recordAssignedCheckpointScan, upsertShiftRecord } from '../src/db/operations.ts';
import { rotateCheckpointCredential, verifyCheckpointCredential } from '../src/db/checkpoint-credentials.ts';
import { issueCheckpointReader, issueGuardCard, recordReaderTap } from '../src/db/card-readers.ts';
import { getVehiclePhoto, listGatehouseVehicleMatches, registerVehicle } from '../src/db/vehicles.ts';

if (process.env.CI !== 'true' || process.env.SQL_HOST !== '127.0.0.1' ||
    process.env.SQL_DB_NAME !== 'watchpost_ci') {
  throw new Error('This script requires the disposable CI database.');
}

try {
  const [legacySite] = await db.select().from(sites).where(eq(sites.ownerUid, 'legacy-ci-owner'));
  assert.equal(legacySite.name, 'Legacy CI site');
  assert.equal(legacySite.companyId, null);
  const [legacyShift] = await db.select().from(shifts).where(eq(shifts.ownerUid, 'legacy-ci-owner'));
  assert.equal(legacyShift.shiftId, 'legacy-shift');
  assert.equal(legacyShift.status, 'SCHEDULED');
  assert.equal(legacyShift.startsAt, null);
  assert.equal(legacyShift.clockedInAt, null);
  const [legacyActivity] = await db.select().from(activityLogs).where(eq(activityLogs.ownerUid, 'legacy-ci-owner'));
  assert.equal(legacyActivity.message, 'Historical sample checkpoint');
  assert.equal(legacyActivity.actorUid, 'legacy-ci-owner');
  assert.equal(legacyActivity.verifiedCheckpointId, null);

  const ownerUid = randomUUID();
  const otherUid = randomUUID();
  const siteId = 'training-site';
  const otherSiteId = 'second-training-site';
  const sampleSite = {
    name: 'Sample site', address: 'Sample address', timezoneLabel: 'UTC',
    buildings: [], gates: [], patrolRoutes: [], zoneOptions: [],
  };
  await db.insert(users).values([
    { uid: ownerUid, email: 'owner@example.test' }, { uid: otherUid, email: 'other@example.test' },
  ]);
  await db.insert(sites).values([
    { ...sampleSite, ownerUid, siteId },
    { ...sampleSite, ownerUid, siteId: otherSiteId },
    { ...sampleSite, ownerUid: otherUid, siteId },
  ]);

  const signedInAt = new Date();
  await getOrCreateUser(otherUid, 'Other@Example.test', null, signedInAt);
  assert.equal(await findRecentPilotGuardAccount('other@example.test', signedInAt), otherUid);
  assert.equal(await findRecentPilotGuardAccount('other@example.test', new Date(signedInAt.getTime() + 900_001)), null);
  await getOrCreateUser(ownerUid, 'other@example.test', null, signedInAt);
  assert.equal(await findRecentPilotGuardAccount('other@example.test', signedInAt), null);
  await getOrCreateUser(ownerUid, 'owner@example.test');
  assert.equal(await findRecentPilotGuardAccount('owner@example.test', signedInAt), null);

  const photo = Buffer.from([0xff, 0xd8, 0x01, 0xff, 0xd9]);
  const vehicle = await registerVehicle(ownerUid, ownerUid, siteId, {
    plateNumber: 'DEMO123', make: 'Sample', model: 'Training', colour: 'Blue',
    registeredOwner: 'Sample driver', photographJpeg: photo.toString('base64'),
  });
  assert.deepEqual(await getVehiclePhoto(ownerUid, siteId, vehicle.id), photo);
  assert.equal(await getVehiclePhoto(ownerUid, otherSiteId, vehicle.id), null);
  assert.equal(await getVehiclePhoto(otherUid, siteId, vehicle.id), null);
  const [gatehouseMatch] = await listGatehouseVehicleMatches(ownerUid, siteId, 'DEMO');
  assert.equal(gatehouseMatch.id, vehicle.id);
  assert.equal(Object.hasOwn(gatehouseMatch, 'image'), false);
  assert.equal(Object.hasOwn(gatehouseMatch, 'photographUrl'), false);
  console.log('Vehicle photo round trip and site and owner isolation passed.');

  const checkpointId = 'sample-gate';
  await db.insert(checkpoints).values({
    ownerUid, siteId, checkpointId, code: 'GATE', label: 'Sample gate', zone: 'Entrance',
    x: 0, y: 0, lastScannedSecAgo: 0, intervalSec: 60, lastGuardName: '', status: 'VERIFIED',
  });
  const previous = await rotateCheckpointCredential(ownerUid, ownerUid, siteId, checkpointId);
  assert.equal(await verifyCheckpointCredential(ownerUid, siteId, checkpointId, previous.credential), true);
  const rotations = await Promise.all([
    rotateCheckpointCredential(ownerUid, ownerUid, siteId, checkpointId),
    rotateCheckpointCredential(ownerUid, ownerUid, siteId, checkpointId),
  ]);
  const active = await Promise.all(rotations.map(({ credential }) =>
    verifyCheckpointCredential(ownerUid, siteId, checkpointId, credential)));
  assert.equal(active.filter(Boolean).length, 1);
  assert.equal(await verifyCheckpointCredential(ownerUid, siteId, checkpointId, previous.credential), false);
  assert.equal(await verifyCheckpointCredential(ownerUid, otherSiteId, checkpointId, rotations[active.indexOf(true)].credential), false);
  console.log('Checkpoint rotation, revocation and exact site binding passed.');

  const old = new Date(Date.now() - 10 * 60_000);
  const critical = {
    ownerUid, siteId, sensorCode: 'TEST', sensorType: 'MOTION_SENSOR', zone: 'Sample zone',
    x: 0, y: 0, severity: 'CRITICAL', title: 'Overdue sample', message: 'Sample alert',
    detectedAt: old.toISOString(), targetGuardIds: [], targetGuardCallsigns: [],
    acknowledgedByCallsigns: [], status: 'ACTIVE', deliveryChannel: 'IN_APP_ONLY', createdAt: old,
  };
  await db.insert(pushAlerts).values([
    { ...critical, alertId: 'overdue' },
    { ...critical, alertId: 'acknowledged', status: 'ACKNOWLEDGED' },
    { ...critical, alertId: 'recent', createdAt: new Date() },
  ]);
  await Promise.all([recordOverdueCriticalAlerts(), recordOverdueCriticalAlerts()]);
  await recordOverdueCriticalAlerts();
  const events = await db.select().from(activityLogs).where(eq(activityLogs.ownerUid, ownerUid));
  assert.equal(events.length, 1);
  assert.equal(events[0].siteId, siteId);
  assert.equal(events[0].type, 'ALERT');
  assert.match(events[0].message, /Overdue sample/);
  console.log('Concurrent escalation checks and repeat execution passed.');

  const rosterNow = new Date('2026-12-02T10:00:00.000Z');
  const shift = {
    id: 'training-roster', siteId, shiftName: 'Morning', window: 'Sample window',
    post: 'Main gate', guardId: 'training-guard', guardName: 'Sample Guard', callsign: 'G1',
    status: 'SCHEDULED',
  } as const;
  await upsertShiftRecord(ownerUid, shift);
  await upsertShiftRecord(ownerUid, {
    ...shift, startsAt: '2026-12-02T09:30:00.000Z', endsAt: '2026-12-02T13:30:00.000Z',
  });
  await upsertShiftRecord(ownerUid, {
    ...shift, id: 'training-arrived', status: 'ACTIVE',
    startsAt: '2026-12-02T09:30:00.000Z', endsAt: '2026-12-02T13:30:00.000Z',
  });
  await Promise.all([recordRosterNoShows(rosterNow), recordRosterNoShows(rosterNow)]);
  await recordRosterNoShows(rosterNow);
  const noShows = (await db.select().from(pushAlerts).where(eq(pushAlerts.ownerUid, ownerUid)))
    .filter(alert => alert.alertId.startsWith('roster-no-show:'));
  assert.equal(noShows.length, 1);
  assert.equal(noShows[0].siteId, siteId);

  const [company] = await db.insert(companies).values({ name: 'Sample company' }).returning();
  const [targetSite] = await db.update(sites).set({ companyId: company.id })
    .where(and(eq(sites.ownerUid, ownerUid), eq(sites.siteId, siteId))).returning();
  const [assignment] = await db.insert(siteAssignments).values({
    sitePk: targetSite.pk, userUid: otherUid, role: 'guard',
  }).returning();
  const attendanceSite = { ownerUid, siteId, sitePk: targetSite.pk };
  const rosterId = 'training-roster';
  assert.equal(await linkRosterGuard(attendanceSite, rosterId, ownerUid), false);
  assert.equal(await linkRosterGuard(attendanceSite, rosterId, otherUid), true);
  assert.equal((await listMyRosterShifts(attendanceSite, ownerUid, rosterNow)).length, 0);
  assert.equal((await listMyRosterShifts(attendanceSite, otherUid, rosterNow)).length, 1);
  assert.equal(await recordGuardAttendance(attendanceSite, ownerUid, rosterId, 'in', rosterNow), null);
  assert.equal(await recordGuardAttendance({ ...attendanceSite, siteId: otherSiteId }, otherUid, rosterId, 'in', rosterNow), null);
  assert.equal(await recordGuardAttendance(attendanceSite, otherUid, rosterId, 'out', rosterNow), null);
  const phoneArrival = new Date(rosterNow.getTime() - 60_000);
  const expiredArrival = new Date(rosterNow.getTime() - 86_400_001);
  assert.equal(await recordGuardAttendance(attendanceSite, otherUid, rosterId, 'in', rosterNow, expiredArrival), null);
  assert.equal(await recordGuardAttendance(attendanceSite, otherUid, rosterId, 'in', rosterNow,
    new Date(rosterNow.getTime() + 60_001)), null);
  const arrivals = await Promise.all([
    recordGuardAttendance(attendanceSite, otherUid, rosterId, 'in', rosterNow, phoneArrival),
    recordGuardAttendance(attendanceSite, otherUid, rosterId, 'in', rosterNow, phoneArrival),
  ]);
  assert.deepEqual(arrivals, [phoneArrival, phoneArrival]);
  assert.equal(await linkRosterGuard(attendanceSite, rosterId, otherUid), false);
  assert.equal(await upsertShiftRecord(ownerUid, { ...shift, status: 'SCHEDULED' }), false);
  const departure = new Date(rosterNow.getTime() + 60_000);
  assert.deepEqual(await recordGuardAttendance(attendanceSite, otherUid, rosterId, 'out', departure), departure);
  const attendanceLogs = (await db.select().from(activityLogs).where(eq(activityLogs.ownerUid, ownerUid)))
    .filter(record => record.logId.startsWith('roster-attendance:'));
  assert.equal(attendanceLogs.length, 2);
  assert.ok(attendanceLogs.every(record => record.actorUid === otherUid));
  assert.ok(attendanceLogs.some(record => record.timestamp === phoneArrival.toISOString() && record.message.includes(rosterNow.toISOString())));

  const card = await issueGuardCard(targetSite.pk, otherUid);
  const reader = await issueCheckpointReader(targetSite.pk, ownerUid, siteId, checkpointId);
  assert.ok(card && reader);
  const eventId = randomUUID();
  const [tap, retry] = await Promise.all([
    recordReaderTap(reader, card, eventId), recordReaderTap(reader, card, eventId),
  ]);
  assert.equal(tap.result, 'recorded');
  assert.deepEqual(tap, retry);
  const scans = (await db.select().from(activityLogs).where(eq(activityLogs.ownerUid, ownerUid)))
    .filter(record => record.type === 'CHECKPOINT');
  assert.equal(scans.length, 1);
  assert.equal(scans[0].actorUid, otherUid);
  const [latestCheckpoint] = await db.select().from(checkpoints)
    .where(and(eq(checkpoints.ownerUid, ownerUid), eq(checkpoints.checkpointId, checkpointId)));
  const recordedAt = latestCheckpoint.lastVerifiedScanAt;
  assert.ok(recordedAt);
  const offline = { id: randomUUID(), occurredAt: new Date(recordedAt.getTime() - 60_000) };
  await Promise.all([
    recordAssignedCheckpointScan(ownerUid, otherUid, siteId, checkpointId, 'QR', offline),
    recordAssignedCheckpointScan(ownerUid, otherUid, siteId, checkpointId, 'QR', offline),
  ]);
  const offlineReceipts = (await db.select().from(activityLogs).where(eq(activityLogs.ownerUid, ownerUid)))
    .filter(record => record.logId.startsWith('checkpoint-scan:'));
  assert.equal(offlineReceipts.length, 1);
  assert.equal(offlineReceipts[0].timestamp, offline.occurredAt.toISOString());
  const [afterReplay] = await db.select().from(checkpoints)
    .where(and(eq(checkpoints.ownerUid, ownerUid), eq(checkpoints.checkpointId, checkpointId)));
  assert.equal(afterReplay.lastVerifiedScanAt?.toISOString(), recordedAt.toISOString());

  const individualShiftId = 'training-individual-patrol';
  const visitNow = new Date();
  const routeStart = new Date(visitNow.getTime() - 120_000);
  const routeEnd = new Date(visitNow.getTime() + 3_600_000);
  await upsertShiftRecord(ownerUid, {
    ...shift, id: individualShiftId, startsAt: routeStart.toISOString(), endsAt: routeEnd.toISOString(),
  });
  assert.equal(await linkRosterGuard(attendanceSite, individualShiftId, otherUid), true);
  assert.deepEqual(await recordGuardAttendance(attendanceSite, otherUid, individualShiftId, 'in', routeStart), routeStart);
  const beforeAttendance = new Date(routeStart.getTime() - 1000);
  await recordAssignedCheckpointScan(ownerUid, otherUid, siteId, checkpointId, 'QR',
    { id: randomUUID(), occurredAt: beforeAttendance });
  await recordAssignedCheckpointScan(ownerUid, ownerUid, siteId, checkpointId, 'NFC',
    { id: randomUUID(), occurredAt: new Date(visitNow.getTime() + 1000) });
  const visits = await listActivePatrolVisits(ownerUid, siteId, new Date(visitNow.getTime() + 2000));
  assert.deepEqual(visits, [{ shiftId: individualShiftId, checkpointId, verifiedAt: scans[0].timestamp }]);
  assert.deepEqual(await listActivePatrolVisits(ownerUid, otherSiteId, visitNow), []);
  assert.deepEqual(await listActivePatrolVisits(otherUid, siteId, visitNow), []);

  const bufferedAt = new Date(Date.now() - 600_000).toISOString();
  const bufferedId = randomUUID();
  const buffered = await recordReaderTap(reader, card, bufferedId, bufferedAt);
  assert.deepEqual(buffered, { result: 'recorded', scannedAt: bufferedAt });
  assert.deepEqual(await recordReaderTap(reader, card, bufferedId, bufferedAt), buffered);
  assert.equal((await recordReaderTap(reader, card, randomUUID(), '2020-01-01T00:00:00.000Z')).result, 'invalid');
  assert.equal((await recordReaderTap(reader, card, randomUUID(), new Date(Date.now() + 120_000).toISOString())).result, 'invalid');
  const [afterBuffered] = await db.select().from(checkpoints)
    .where(and(eq(checkpoints.ownerUid, ownerUid), eq(checkpoints.checkpointId, checkpointId)));
  assert.ok(afterBuffered.lastVerifiedScanAt && afterBuffered.lastVerifiedScanAt > new Date(bufferedAt));

  const replacement = await issueCheckpointReader(targetSite.pk, ownerUid, siteId, checkpointId);
  assert.ok(replacement);
  assert.equal((await recordReaderTap(reader, card, randomUUID())).result, 'denied');
  await db.update(siteAssignments).set({ status: 'revoked', updatedAt: new Date() })
    .where(eq(siteAssignments.id, assignment.id));
  assert.equal((await recordReaderTap(replacement, card, randomUUID())).result, 'denied');
  await db.update(siteAssignments).set({ status: 'active', updatedAt: new Date(Date.now() + 1000) })
    .where(eq(siteAssignments.id, assignment.id));
  assert.equal((await recordReaderTap(replacement, card, randomUUID())).result, 'denied');
  console.log('Reader retries, guard attribution, key rotation and assignment invalidation passed.');
  const unvisitedId = 'training-back-gate';
  const checkpoint = { checkpointId: unvisitedId, code: 'BACK', label: 'Back gate', zone: 'Yard',
    x: 0, y: 0, lastScannedSecAgo: 0, intervalSec: 60, lastGuardName: '', status: 'PENDING' };
  await db.insert(checkpoints).values([
    { ...checkpoint, ownerUid, siteId },
    { ...checkpoint, ownerUid: otherUid, siteId },
  ]);
  await db.update(sites).set({ patrolRoutes: [{
    id: 'training-route', name: 'Back gate route', waypoints: [], checkpointIds: [unvisitedId],
  }] }).where(and(eq(sites.ownerUid, ownerUid), eq(sites.siteId, siteId)));
  await db.insert(guards).values({
    ownerUid, siteId, guardId: shift.guardId, callsign: shift.callsign, name: shift.guardName,
    badgeId: 'sample', role: 'Guard', post: shift.post, initials: 'SG', status: 'ON_PATROL',
    routeId: 'training-route', posX: 0, posY: 0, batteryPct: 100, radioDbm: -60,
    lastCheckInSecAgo: 0, checkInIntervalSec: 60, shiftWindow: shift.window, notes: '',
  });
  const patrolAlerts = async () => (await db.select().from(pushAlerts)).filter(item => item.sensorType === 'PATROL');
  await recordOverduePatrolCheckpoints(new Date('2026-12-02T09:30:59.000Z'));
  assert.equal((await patrolAlerts()).length, 0);
  await Promise.all([recordOverduePatrolCheckpoints(rosterNow), recordOverduePatrolCheckpoints(rosterNow)]);
  await recordOverduePatrolCheckpoints(rosterNow);
  const [missed] = await patrolAlerts();
  assert.equal((await patrolAlerts()).length, 1);
  assert.equal(missed.ownerUid, ownerUid);
  assert.equal(missed.siteId, siteId);
  assert.match(missed.message, /Back gate/);
  await db.update(checkpoints).set({ lastVerifiedScanAt: rosterNow })
    .where(and(eq(checkpoints.ownerUid, ownerUid), eq(checkpoints.checkpointId, unvisitedId)));
  await recordOverduePatrolCheckpoints(new Date(rosterNow.getTime() + 59_000));
  assert.equal((await patrolAlerts()).length, 1);
  await recordOverduePatrolCheckpoints(new Date(rosterNow.getTime() + 60_000));
  assert.equal((await patrolAlerts()).length, 2);
  await db.update(pushAlerts).set({ createdAt: new Date(Date.now() - 360_000) })
    .where(eq(pushAlerts.pk, missed.pk));
  await recordOverdueCriticalAlerts();
  const [patrolEscalation] = await db.select().from(activityLogs)
    .where(and(eq(activityLogs.ownerUid, ownerUid), eq(activityLogs.logId, 'alert-escalation:' + missed.pk)));
  assert.match(patrolEscalation.message, /Patrol alert unacknowledged/);
} finally {
  await createPool().end();
}
