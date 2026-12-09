import { and, desc, eq, isNull, or, sql } from 'drizzle-orm';
import { createHash, randomUUID } from 'node:crypto';
import { db } from './index.ts';
import {
  activityLogs,
  armoryHandovers,
  armoryWeapons,
  checkpoints,
  guards,
  incidents,
  mapsBriefings,
  pushAlerts,
  passDownLogs,
  sensors,
  visitorLogs,
  shifts,
  sites,
} from './schema.ts';
import type {
  ActivityLogEntry,
  ArmoryHandoverLog,
  ArmoryWeaponRecord,
  Checkpoint,
  CheckpointStatus,
  Guard,
  GuardStatus,
  Incident,
  IncidentSeverity,
  IncidentStatus,
  MapsPlaceLink,
  PushAlert,
  PushAlertStatus,
  SensorNode,
  SensorType,
  ShiftAssignment,
  ShiftStatus,
  SiteConfig,
  SiteId,
  SiteMapsBriefing,
  VisitorRecord,
  VisitorPurpose,
  PassDownLogRecord,
} from '../types.ts';

async function assertOwnedSite(uid: string, siteId: string): Promise<void> {
  if (!uid || !siteId) {
    throw new Error('A valid authenticated user and site are required.');
  }
  const [site] = await db
    .select({ pk: sites.pk })
    .from(sites)
    .where(and(eq(sites.ownerUid, uid), eq(sites.siteId, siteId)))
    .limit(1);
  if (!site) {
    throw new Error('Site not found or access denied.');
  }
}

function assertPayloadSiteReferences(payload: WorkspacePayload): void {
  const siteIds = new Set(Object.values(payload.sites).map((site) => site.id));
  const records = [
    ...payload.guards,
    ...payload.checkpoints,
    ...payload.incidents,
    ...payload.sensors,
    ...payload.pushAlerts,
    ...payload.shifts,
    ...payload.activity,
    ...(payload.visitors ?? []),
    ...(payload.passDownLogs ?? []),
    ...(payload.armoryWeapons ?? []),
    ...(payload.armoryHandovers ?? []),
  ];
  if (records.some((record) => !siteIds.has(record.siteId))) {
    throw new Error('Workspace contains records referencing an unknown site.');
  }
  for (const weapon of payload.armoryWeapons ?? []) {
    if (weapon.status === 'ISSUED' && !weapon.assignedGuardId) {
      throw new Error('Issued armory weapons must be assigned to a guard.');
    }
    if (weapon.assignedGuardId && !payload.guards.some(
      (guard) => guard.id === weapon.assignedGuardId && guard.siteId === weapon.siteId
    )) {
      throw new Error('Armory weapon assignment references a guard outside its site.');
    }
  }
  if (payload.briefings && Object.keys(payload.briefings).some((siteId) => !siteIds.has(siteId))) {
    throw new Error('Workspace contains a briefing referencing an unknown site.');
  }
}

export interface WorkspacePayload {
  sites: Record<SiteId, SiteConfig>;
  guards: Guard[];
  checkpoints: Checkpoint[];
  incidents: Incident[];
  activity: ActivityLogEntry[];
  shifts: ShiftAssignment[];
  sensors: SensorNode[];
  pushAlerts: PushAlert[];
  briefings?: Record<SiteId, SiteMapsBriefing>;
  visitors?: VisitorRecord[];
  passDownLogs?: PassDownLogRecord[];
  armoryWeapons?: ArmoryWeaponRecord[];
  armoryHandovers?: ArmoryHandoverLog[];
}

export async function loadWorkspaceForUser(uid: string): Promise<WorkspacePayload | null> {
  try {
    const siteRows = await db
      .select()
      .from(sites)
      .where(eq(sites.ownerUid, uid));

    if (siteRows.length === 0) {
      return null;
    }

    const [
      guardRows,
      checkpointRows,
      incidentRows,
      sensorRows,
      alertRows,
      shiftRows,
      logRows,
      briefingRows,
      visitorRows,
      passDownRows,
      armoryWeaponRows,
      armoryHandoverRows,
    ] = await Promise.all([
      db.select().from(guards).where(eq(guards.ownerUid, uid)),
      db.select().from(checkpoints).where(eq(checkpoints.ownerUid, uid)),
      db
        .select()
        .from(incidents)
        .where(eq(incidents.ownerUid, uid))
        .orderBy(desc(incidents.createdAt)),
      db.select().from(sensors).where(eq(sensors.ownerUid, uid)),
      db
        .select()
        .from(pushAlerts)
        .where(eq(pushAlerts.ownerUid, uid))
        .orderBy(desc(pushAlerts.createdAt)),
      db.select().from(shifts).where(eq(shifts.ownerUid, uid)),
      db
        .select()
        .from(activityLogs)
        .where(eq(activityLogs.ownerUid, uid))
        .orderBy(desc(activityLogs.createdAt))
        .limit(40),
      db.select().from(mapsBriefings).where(eq(mapsBriefings.ownerUid, uid)),
      db.select().from(visitorLogs).where(eq(visitorLogs.ownerUid, uid)).orderBy(desc(visitorLogs.createdAt)),
      db.select().from(passDownLogs).where(eq(passDownLogs.ownerUid, uid)).orderBy(desc(passDownLogs.createdAt)),
      db.select().from(armoryWeapons).where(eq(armoryWeapons.ownerUid, uid)),
      db.select().from(armoryHandovers).where(eq(armoryHandovers.ownerUid, uid)).orderBy(desc(armoryHandovers.createdAt)),
    ]);

    const sitesMap: Record<SiteId, SiteConfig> = {};
    for (const row of siteRows) {
      sitesMap[row.siteId] = {
        id: row.siteId,
        name: row.name,
        address: row.address,
        timezoneLabel: row.timezoneLabel,
        latitude: row.latitude ?? undefined,
        longitude: row.longitude ?? undefined,
        buildings: row.buildings,
        gates: row.gates,
        patrolRoutes: row.patrolRoutes,
        zoneOptions: row.zoneOptions,
      };
    }

    const briefingsMap: Record<SiteId, SiteMapsBriefing> = {};
    for (const row of briefingRows) {
      briefingsMap[row.siteId] = {
        siteId: row.siteId,
        siteName: row.siteName,
        address: row.address,
        latitude: row.latitude ?? undefined,
        longitude: row.longitude ?? undefined,
        summary: row.summary,
        places: row.places,
        updatedAt: row.updatedAt.toISOString(),
      };
    }

    return {
      sites: sitesMap,
      guards: guardRows.map((g) => ({
        id: g.guardId,
        callsign: g.callsign,
        name: g.name,
        badgeId: g.badgeId,
        role: g.role,
        siteId: g.siteId,
        post: g.post,
        avatarUrl: g.avatarUrl ?? undefined,
        initials: g.initials,
        status: g.status as GuardStatus,
        routeId: g.routeId,
        cardUid: g.cardUid ?? undefined,
        waypointIndex: g.waypointIndex,
        segmentProgress: g.segmentProgress,
        position: { x: g.posX, y: g.posY },
        batteryPct: g.batteryPct,
        radioDbm: g.radioDbm,
        lastCheckInSecAgo: g.lastCheckInSecAgo,
        checkInIntervalSec: g.checkInIntervalSec,
        shiftWindow: g.shiftWindow,
        notes: g.notes,
      })),
      checkpoints: checkpointRows.map((c) => ({
        id: c.checkpointId,
        code: c.code,
        label: c.label,
        zone: c.zone,
        siteId: c.siteId,
        x: c.x,
        y: c.y,
        lastScannedSecAgo: c.lastVerifiedScanAt ? Math.max(0, Math.floor((Date.now() - c.lastVerifiedScanAt.getTime()) / 1000)) : c.lastScannedSecAgo,
        lastVerifiedScanAt: c.lastVerifiedScanAt?.toISOString() ?? null,
        intervalSec: c.intervalSec,
        lastGuardName: c.lastGuardName,
        status: c.status as CheckpointStatus,
      })),
      incidents: incidentRows.map((inc) => ({
        id: inc.incidentId,
        siteId: inc.siteId,
        title: inc.title,
        zone: inc.zone,
        x: inc.x,
        y: inc.y,
        severity: inc.severity as IncidentSeverity,
        status: inc.status as IncidentStatus,
        reportedAt: inc.reportedAt,
        assignedGuardId: inc.assignedGuardId,
        assignedGuardName: inc.assignedGuardName,
        description: inc.description,
        resolutionNote: inc.resolutionNote ?? undefined,
        photoEvidence: inc.photoEvidence ?? undefined,
      })),
      sensors: sensorRows.map((s) => ({
        id: s.sensorId,
        code: s.code,
        label: s.label,
        type: s.type as SensorType,
        zone: s.zone,
        siteId: s.siteId,
        x: s.x,
        y: s.y,
        armed: s.armed,
      })),
      pushAlerts: alertRows.map((a) => ({
        id: a.alertId,
        siteId: a.siteId,
        sensorCode: a.sensorCode,
        sensorType: a.sensorType as SensorType,
        zone: a.zone,
        x: a.x,
        y: a.y,
        severity: a.severity as 'CRITICAL' | 'HIGH',
        title: a.title,
        message: a.message,
        detectedAt: a.detectedAt,
        targetGuardIds: a.targetGuardIds,
        targetGuardCallsigns: a.targetGuardCallsigns,
        acknowledgedByCallsigns: a.acknowledgedByCallsigns,
        status: a.status as PushAlertStatus,
        deliveryChannel: a.deliveryChannel as 'IN_APP_AND_PUSH' | 'IN_APP_ONLY',
      })),
      shifts: shiftRows.map((sh) => ({
        id: sh.shiftId,
        siteId: sh.siteId,
        shiftName: sh.shiftName as 'Morning' | 'Swing' | 'Night',
        window: sh.window,
        post: sh.post,
        guardId: sh.guardId,
        guardName: sh.guardName,
        callsign: sh.callsign,
        status: sh.status as ShiftStatus,
        startsAt: sh.startsAt?.toISOString(),
        endsAt: sh.endsAt?.toISOString(),
        assignmentId: sh.assignmentId ?? undefined,
        clockedInAt: sh.clockedInAt?.toISOString(),
        clockedOutAt: sh.clockedOutAt?.toISOString(),
      })),
      activity: logRows.map((l) => ({
        id: l.logId,
        siteId: l.siteId,
        timestamp: l.timestamp,
        guardName: l.guardName,
        callsign: l.callsign,
        type: l.type as ActivityLogEntry['type'],
        message: l.message,
      })),
      briefings: briefingsMap,
      visitors: visitorRows.map((v) => ({
        id: v.visitorId, siteId: v.siteId, visitorName: v.visitorName,
        company: v.company, purpose: v.purpose as VisitorRecord['purpose'],
        vehiclePlate: v.vehiclePlate ?? undefined, badgeNumber: v.badgeNumber,
        hostPerson: v.hostPerson, receptionContactName: v.receptionContactName ?? undefined, receptionConfirmedAt: v.receptionConfirmedAt?.toISOString(), checkedInAt: v.checkedInAt,
        checkedOutAt: v.checkedOutAt ?? undefined,
        status: v.status as VisitorRecord['status'], notes: v.notes ?? undefined,
      })),
      armoryWeapons: armoryWeaponRows.map((w) => ({
        id: w.weaponId, siteId: w.siteId, weaponType: w.weaponType,
        serialNumber: w.serialNumber, assignedGuardId: w.assignedGuardId ?? undefined,
        assignedGuardName: w.assignedGuardName ?? undefined,
        ammunitionRounds: w.ammunitionRounds, magazineCount: w.magazineCount,
        condition: w.condition as ArmoryWeaponRecord['condition'],
        issuedAt: w.issuedAt ?? undefined,
        status: w.status as ArmoryWeaponRecord['status'],
        ballisticsVerified: w.ballisticsVerified, notes: w.notes ?? undefined,
      })),
      armoryHandovers: armoryHandoverRows.map((h) => ({
        id: h.handoverId, siteId: h.siteId, shiftName: h.shiftName,
        shiftWindow: h.shiftWindow, outgoingArmorer: h.outgoingArmorer,
        incomingArmorer: h.incomingArmorer, weaponsAccountedTotal: h.weaponsAccountedTotal,
        ammunitionTotalRounds: h.ammunitionTotalRounds,
        ballisticsAuditPassed: h.ballisticsAuditPassed, loggedAt: h.loggedAt, notes: h.notes,
      })),
      passDownLogs: passDownRows.map((p) => ({
        id: p.passDownId, siteId: p.siteId, shiftWindow: p.shiftWindow,
        shiftName: p.shiftName, outgoingGuardName: p.outgoingGuardName,
        outgoingGuardCallsign: p.outgoingGuardCallsign,
        incomingGuardName: p.incomingGuardName,
        incomingGuardCallsign: p.incomingGuardCallsign,
        keysAccountedFor: p.keysAccountedFor, radiosAccountedFor: p.radiosAccountedFor,
        equipmentNotes: p.equipmentNotes,
        patrolVehicleMileage: p.patrolVehicleMileage ?? undefined,
        standingOrders: p.standingOrders, openHazards: p.openHazards,
        acknowledged: p.acknowledged, loggedAt: p.loggedAt,
      })),
    };
  } catch (error) {
    console.error('Database query failed in loadWorkspaceForUser:', error);
    throw new Error('Failed to load operational workspace.', { cause: error });
  }
}


/**
 * Returns only one assigned site from its owner's workspace. Site IDs are
 * unique per owner, and the owner UID is resolved from the exact site primary
 * key before this function is called. Guard users never receive armory data.
 */
export async function loadWorkspaceForAssignedSite(
  ownerUid: string,
  siteId: string,
  role: 'site_supervisor' | 'guard'
): Promise<WorkspacePayload | null> {
  if (!ownerUid || !siteId) throw new Error('A valid site owner and site are required.');
  const workspace = await loadWorkspaceForUser(ownerUid);
  if (!workspace || !workspace.sites[siteId]) return null;

  const onlySite = <T extends { siteId: string }>(records: T[]) =>
    records.filter((record) => record.siteId === siteId);

  return {
    sites: { [siteId]: workspace.sites[siteId] },
    guards: role === 'site_supervisor' ? onlySite(workspace.guards) : [],
    checkpoints: onlySite(workspace.checkpoints),
    incidents: onlySite(workspace.incidents),
    activity: role === 'site_supervisor' ? onlySite(workspace.activity) : [],
    shifts: role === 'site_supervisor' ? onlySite(workspace.shifts) : [],
    sensors: role === 'site_supervisor' ? onlySite(workspace.sensors) : [],
    pushAlerts: role === 'site_supervisor' ? onlySite(workspace.pushAlerts) : [],
    briefings: role === 'site_supervisor' && workspace.briefings?.[siteId]
      ? { [siteId]: workspace.briefings[siteId] }
      : {},
    visitors: role === 'site_supervisor' ? onlySite(workspace.visitors ?? []) : [],
    passDownLogs: onlySite(workspace.passDownLogs ?? []),
    armoryWeapons: role === 'site_supervisor'
      ? onlySite(workspace.armoryWeapons ?? [])
      : [],
    armoryHandovers: role === 'site_supervisor'
      ? onlySite(workspace.armoryHandovers ?? [])
      : [],
  };
}


/**
 * Record a checkpoint scan from an assigned guard/supervisor. Only mutable scan
 * fields are updated; checkpoint configuration is never accepted from the caller.
 * The activity row stores the authenticated actor separately from the data owner.
 */
export async function recordAssignedCheckpointScan(
  ownerUid: string,
  actorUid: string,
  siteId: string,
  checkpointId: string,
  method: 'NFC' | 'QR' = 'NFC',
  replay?: { id: string; occurredAt: Date },
): Promise<void> {
  if (!ownerUid || !actorUid || !siteId || !checkpointId || checkpointId.length > 160) {
    throw new Error('Invalid checkpoint scan details.');
  }
  const timestamp = new Date();
  const occurredAt = replay?.occurredAt ?? timestamp;
  const logId = replay
    ? 'checkpoint-scan:' + createHash('sha256')
        .update(JSON.stringify([actorUid, siteId, checkpointId, replay.id])).digest('hex')
    : randomUUID();

  await db.transaction(async (tx) => {
    const [receipt] = await tx.insert(activityLogs).values({
      ownerUid,
      actorUid,
      logId,
      siteId,
      timestamp: occurredAt.toISOString(),
      verifiedCheckpointId: checkpointId,
      guardName: actorUid,
      callsign: actorUid.slice(0, 12),
      type: 'CHECKPOINT',
      message: `Checkpoint ${checkpointId} scanned via ${method}.`,
    }).onConflictDoNothing({ target: [activityLogs.ownerUid, activityLogs.logId] })
      .returning({ logId: activityLogs.logId });
    if (!receipt) return;

    const newer = sql`(${checkpoints.lastVerifiedScanAt} is null or ${checkpoints.lastVerifiedScanAt} <= ${occurredAt.toISOString()}::timestamptz)`;
    const [checkpoint] = await tx.update(checkpoints)
      .set({
        lastScannedSecAgo: sql`case when ${newer} then ${Math.floor((timestamp.getTime() - occurredAt.getTime()) / 1000)} else ${checkpoints.lastScannedSecAgo} end`,
        lastVerifiedScanAt: sql`case when ${newer} then ${occurredAt.toISOString()}::timestamptz else ${checkpoints.lastVerifiedScanAt} end`,
        status: sql`case when ${newer} then 'VERIFIED' else ${checkpoints.status} end`,
        lastGuardName: sql`case when ${newer} then ${actorUid} else ${checkpoints.lastGuardName} end`,
        updatedAt: timestamp,
      })
      .where(and(
        eq(checkpoints.ownerUid, ownerUid),
        eq(checkpoints.siteId, siteId),
        eq(checkpoints.checkpointId, checkpointId),
      ))
      .returning({ checkpointId: checkpoints.checkpointId });
    if (!checkpoint) throw new Error('Checkpoint not found at this assigned site.');
  });
}

/**
 * Create an incident for an assigned site without allowing an assigned user to
 * overwrite an existing incident or set its status to resolved.
 */
export async function createAssignedIncidentRecord(
  ownerUid: string,
  actorUid: string,
  incident: Incident
): Promise<void> {
  if (
    !ownerUid || !actorUid || !incident.id?.trim() || incident.id.length > 160 ||
    typeof incident.siteId !== 'string' || !incident.siteId.trim() ||
    typeof incident.title !== 'string' || !incident.title.trim() || incident.title.length > 240 ||
    typeof incident.description !== 'string' || incident.description.length > 12000 ||
    typeof incident.zone !== 'string' || incident.zone.length > 160 ||
    !['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(incident.severity) ||
    !Number.isSafeInteger(incident.x) || !Number.isSafeInteger(incident.y) ||
    (incident.photoEvidence != null && (!Array.isArray(incident.photoEvidence) || incident.photoEvidence.length > 8 ||
      incident.photoEvidence.some((photo) => typeof photo.dataUrl !== 'string' || photo.dataUrl.length > 1500000)))
  ) throw new Error('Invalid incident details.');

  await db.transaction(async (tx) => {
    const [site] = await tx.select({ pk: sites.pk })
      .from(sites)
      .where(and(eq(sites.ownerUid, ownerUid), eq(sites.siteId, incident.siteId)))
      .limit(1);
    if (!site) throw new Error('Incident site not found or access denied.');

    const [inserted] = await tx.insert(incidents).values({
      ownerUid,
      incidentId: incident.id,
      siteId: incident.siteId,
      title: incident.title.trim(),
      zone: incident.zone,
      x: incident.x,
      y: incident.y,
      severity: incident.severity,
      status: 'OPEN',
      reportedAt: new Date().toISOString(),
      assignedGuardId: '',
      assignedGuardName: actorUid,
      description: incident.description,
      resolutionNote: null,
      photoEvidence: incident.photoEvidence ?? null,
    }).onConflictDoNothing().returning({ id: incidents.incidentId });

    if (!inserted) {
      const [existing] = await tx.select().from(incidents).where(and(
        eq(incidents.ownerUid, ownerUid), eq(incidents.siteId, incident.siteId),
        eq(incidents.incidentId, incident.id),
      )).limit(1);
      if (!existing || existing.assignedGuardName !== actorUid ||
          existing.title !== incident.title.trim() || existing.zone !== incident.zone ||
          existing.description !== incident.description || existing.severity !== incident.severity ||
          existing.x !== incident.x || existing.y !== incident.y ||
          JSON.stringify(existing.photoEvidence ?? null) !== JSON.stringify(incident.photoEvidence ?? null)) {
        throw new Error('Incident identifier conflicts with an existing report.');
      }
      return; // Identical authenticated retry: do not duplicate the audit event.
    }

    await tx.insert(activityLogs).values({
      ownerUid,
      actorUid,
      logId: randomUUID(),
      siteId: incident.siteId,
      timestamp: new Date().toISOString(),
      guardName: actorUid,
      callsign: actorUid.slice(0, 12),
      type: 'INCIDENT',
      message: `Incident reported: ${incident.title.trim()}.`,
    });
  });
}


/**
 * Resolve an incident for an assigned site supervisor. Only the incident's
 * status, resolution note and update timestamp can change; the update is
 * conditional on an unresolved state and is paired transactionally with audit.
 */
export async function resolveAssignedIncident(
  ownerUid: string,
  actorUid: string,
  siteId: string,
  incidentId: string,
  resolutionNote: string
): Promise<void> {
  const note = typeof resolutionNote === 'string' ? resolutionNote.trim() : '';
  if (!ownerUid || !actorUid || !siteId || !incidentId ||
      incidentId.length > 160 || !note || note.length > 4000) {
    throw new Error('A valid incident and resolution note are required.');
  }

  await db.transaction(async (tx) => {
    const [updated] = await tx.update(incidents)
      .set({
        status: 'RESOLVED',
        resolutionNote: note,
        updatedAt: new Date(),
      })
      .where(and(
        eq(incidents.ownerUid, ownerUid),
        eq(incidents.siteId, siteId),
        eq(incidents.incidentId, incidentId),
        or(eq(incidents.status, 'OPEN'), eq(incidents.status, 'INVESTIGATING')),
      ))
      .returning({ incidentId: incidents.incidentId, title: incidents.title });

    if (!updated) {
      throw new Error('Unresolved incident not found at this assigned site.');
    }

    await tx.insert(activityLogs).values({
      ownerUid,
      actorUid,
      logId: randomUUID(),
      siteId,
      timestamp: new Date().toISOString(),
      guardName: actorUid,
      callsign: actorUid.slice(0, 12),
      type: 'INCIDENT',
      message: `Incident resolved: ${updated.title}. Resolution: ${note}`,
    });
  });
}

export async function bootstrapWorkspaceForUser(
  uid: string,
  payload: WorkspacePayload,
  reset = false
) {
  try {
    assertPayloadSiteReferences(payload);
    await db.transaction(async (tx) => {
      if (reset) {
        await tx.delete(activityLogs).where(eq(activityLogs.ownerUid, uid));
        await tx.delete(visitorLogs).where(eq(visitorLogs.ownerUid, uid));
        await tx.delete(passDownLogs).where(eq(passDownLogs.ownerUid, uid));
        await tx.delete(armoryHandovers).where(eq(armoryHandovers.ownerUid, uid));
        await tx.delete(armoryWeapons).where(eq(armoryWeapons.ownerUid, uid));
        await tx.delete(pushAlerts).where(eq(pushAlerts.ownerUid, uid));
        await tx.delete(shifts).where(eq(shifts.ownerUid, uid));
        await tx.delete(sensors).where(eq(sensors.ownerUid, uid));
        await tx.delete(incidents).where(eq(incidents.ownerUid, uid));
        await tx.delete(checkpoints).where(eq(checkpoints.ownerUid, uid));
        await tx.delete(guards).where(eq(guards.ownerUid, uid));
        // Preserve sites already linked to a company. A workspace restore must
        // not silently detach client/company ownership or cascade site assignments.
        await tx.delete(sites).where(and(eq(sites.ownerUid, uid), isNull(sites.companyId)));
      } else {
        const existing = await tx
          .select({ pk: sites.pk })
          .from(sites)
          .where(eq(sites.ownerUid, uid))
          .limit(1);
        if (existing.length > 0) return;
      }

      const siteList = Object.values(payload.sites);
      if (siteList.length > 0) {
        await tx
          .insert(sites)
          .values(
            siteList.map((s) => ({
              ownerUid: uid,
              siteId: s.id,
              name: s.name,
              address: s.address,
              timezoneLabel: s.timezoneLabel,
              latitude: s.latitude ?? null,
              longitude: s.longitude ?? null,
              buildings: s.buildings,
              gates: s.gates,
              patrolRoutes: s.patrolRoutes,
              zoneOptions: s.zoneOptions,
            }))
          )
          .onConflictDoNothing();
      }

      if (payload.guards.length > 0) {
        await tx
          .insert(guards)
          .values(
            payload.guards.map((g) => ({
              ownerUid: uid,
              guardId: g.id,
              siteId: g.siteId,
              callsign: g.callsign,
              name: g.name,
              badgeId: g.badgeId,
              role: g.role,
              post: g.post,
              avatarUrl: g.avatarUrl ?? null,
              initials: g.initials,
              status: g.status,
              routeId: g.routeId,
              waypointIndex: g.waypointIndex,
              segmentProgress: g.segmentProgress,
              posX: g.position.x,
              posY: g.position.y,
              batteryPct: g.batteryPct,
              radioDbm: g.radioDbm,
              lastCheckInSecAgo: g.lastCheckInSecAgo,
              checkInIntervalSec: g.checkInIntervalSec,
              shiftWindow: g.shiftWindow,
              notes: g.notes,
            }))
          )
          .onConflictDoNothing();
      }

      if (payload.checkpoints.length > 0) {
        await tx
          .insert(checkpoints)
          .values(
            payload.checkpoints.map((c) => ({
              ownerUid: uid,
              checkpointId: c.id,
              siteId: c.siteId,
              code: c.code,
              label: c.label,
              zone: c.zone,
              x: c.x,
              y: c.y,
              lastScannedSecAgo: c.lastScannedSecAgo,
              intervalSec: c.intervalSec,
              lastGuardName: c.lastGuardName,
              status: c.status,
            }))
          )
          .onConflictDoNothing();
      }

      if (payload.incidents.length > 0) {
        await tx
          .insert(incidents)
          .values(
            payload.incidents.map((inc) => ({
              ownerUid: uid,
              incidentId: inc.id,
              siteId: inc.siteId,
              title: inc.title,
              zone: inc.zone,
              x: inc.x,
              y: inc.y,
              severity: inc.severity,
              status: inc.status,
              reportedAt: inc.reportedAt,
              assignedGuardId: inc.assignedGuardId,
              assignedGuardName: inc.assignedGuardName,
              description: inc.description,
              resolutionNote: inc.resolutionNote ?? null,
              photoEvidence: inc.photoEvidence ?? null,
            }))
          )
          .onConflictDoNothing();
      }

      if (payload.sensors.length > 0) {
        await tx
          .insert(sensors)
          .values(
            payload.sensors.map((s) => ({
              ownerUid: uid,
              sensorId: s.id,
              siteId: s.siteId,
              code: s.code,
              label: s.label,
              type: s.type,
              zone: s.zone,
              x: s.x,
              y: s.y,
              armed: s.armed,
            }))
          )
          .onConflictDoNothing();
      }

      if (payload.pushAlerts.length > 0) {
        await tx
          .insert(pushAlerts)
          .values(
            payload.pushAlerts.map((a) => ({
              ownerUid: uid,
              alertId: a.id,
              siteId: a.siteId,
              sensorCode: a.sensorCode,
              sensorType: a.sensorType,
              zone: a.zone,
              x: a.x,
              y: a.y,
              severity: a.severity,
              title: a.title,
              message: a.message,
              detectedAt: a.detectedAt,
              targetGuardIds: a.targetGuardIds,
              targetGuardCallsigns: a.targetGuardCallsigns,
              acknowledgedByCallsigns: a.acknowledgedByCallsigns,
              status: a.status,
              deliveryChannel: a.deliveryChannel,
            }))
          )
          .onConflictDoNothing();
      }

      if (payload.shifts.length > 0) {
        await tx
          .insert(shifts)
          .values(
            payload.shifts.map((sh) => ({
              ownerUid: uid,
              shiftId: sh.id,
              siteId: sh.siteId,
              shiftName: sh.shiftName,
              window: sh.window,
              post: sh.post,
              guardId: sh.guardId,
              guardName: sh.guardName,
              callsign: sh.callsign,
              status: sh.status,
              ...shiftSchedule(sh),
            }))
          )
          .onConflictDoNothing();
      }

      if (payload.visitors?.length) {
        await tx.insert(visitorLogs).values(payload.visitors.map((v) => ({
          ownerUid: uid, visitorId: v.id, siteId: v.siteId,
          visitorName: v.visitorName, company: v.company, purpose: v.purpose,
          vehiclePlate: v.vehiclePlate ?? null, badgeNumber: v.badgeNumber,
          hostPerson: v.hostPerson, receptionContactName: v.receptionContactName ?? null,
          receptionConfirmedAt: v.receptionConfirmedAt ? new Date(v.receptionConfirmedAt) : null, checkedInAt: v.checkedInAt,
          checkedOutAt: v.checkedOutAt ?? null, status: v.status, notes: v.notes ?? null,
        }))).onConflictDoNothing();
      }
      if (payload.passDownLogs?.length) {
        await tx.insert(passDownLogs).values(payload.passDownLogs.map((p) => ({
          ownerUid: uid, passDownId: p.id, siteId: p.siteId,
          shiftWindow: p.shiftWindow, shiftName: p.shiftName,
          outgoingGuardName: p.outgoingGuardName,
          outgoingGuardCallsign: p.outgoingGuardCallsign,
          incomingGuardName: p.incomingGuardName,
          incomingGuardCallsign: p.incomingGuardCallsign,
          keysAccountedFor: p.keysAccountedFor, radiosAccountedFor: p.radiosAccountedFor,
          equipmentNotes: p.equipmentNotes,
          patrolVehicleMileage: p.patrolVehicleMileage ?? null,
          standingOrders: p.standingOrders, openHazards: p.openHazards,
          acknowledged: p.acknowledged, loggedAt: p.loggedAt,
        }))).onConflictDoNothing();
      }
      if (payload.armoryWeapons?.length) {
        await tx.insert(armoryWeapons).values(payload.armoryWeapons.map((w) => ({
          ownerUid: uid, weaponId: w.id, siteId: w.siteId, weaponType: w.weaponType,
          serialNumber: w.serialNumber, assignedGuardId: w.assignedGuardId ?? null,
          assignedGuardName: w.assignedGuardName ?? null,
          ammunitionRounds: w.ammunitionRounds, magazineCount: w.magazineCount,
          condition: w.condition, issuedAt: w.issuedAt ?? null, status: w.status,
          ballisticsVerified: w.ballisticsVerified, notes: w.notes ?? null,
        }))).onConflictDoNothing();
      }
      if (payload.armoryHandovers?.length) {
        await tx.insert(armoryHandovers).values(payload.armoryHandovers.map((h) => ({
          ownerUid: uid, handoverId: h.id, siteId: h.siteId, shiftName: h.shiftName,
          shiftWindow: h.shiftWindow, outgoingArmorer: h.outgoingArmorer,
          incomingArmorer: h.incomingArmorer, weaponsAccountedTotal: h.weaponsAccountedTotal,
          ammunitionTotalRounds: h.ammunitionTotalRounds,
          ballisticsAuditPassed: h.ballisticsAuditPassed, loggedAt: h.loggedAt, notes: h.notes,
        }))).onConflictDoNothing();
      }
      if (payload.activity.length > 0) {
        await tx
          .insert(activityLogs)
          .values(
            payload.activity.slice(0, 40).map((l) => ({
              ownerUid: uid,
              actorUid: uid,
              logId: l.id,
              siteId: l.siteId,
              timestamp: l.timestamp,
              guardName: l.guardName,
              callsign: l.callsign,
              type: l.type,
              message: l.message,
            }))
          )
          .onConflictDoNothing();
      }
    });
  } catch (error) {
    console.error('Database query failed in bootstrapWorkspaceForUser:', error);
    throw new Error('Failed to initialize workspace records.', { cause: error });
  }
}

export async function upsertSiteRecord(uid: string, site: SiteConfig) {
  try {
    await db
      .insert(sites)
      .values({
        ownerUid: uid,
        siteId: site.id,
        name: site.name,
        address: site.address,
        timezoneLabel: site.timezoneLabel,
        latitude: site.latitude ?? null,
        longitude: site.longitude ?? null,
        buildings: site.buildings,
        gates: site.gates,
        patrolRoutes: site.patrolRoutes,
        zoneOptions: site.zoneOptions,
      })
      .onConflictDoUpdate({
        target: [sites.ownerUid, sites.siteId],
        set: {
          name: site.name,
          address: site.address,
          timezoneLabel: site.timezoneLabel,
          latitude: site.latitude ?? null,
          longitude: site.longitude ?? null,
          buildings: site.buildings,
          gates: site.gates,
          patrolRoutes: site.patrolRoutes,
          zoneOptions: site.zoneOptions,
          updatedAt: new Date(),
        },
      });
  } catch (error) {
    console.error('Database query failed in upsertSiteRecord:', error);
    throw new Error('Failed to save facility record.', { cause: error });
  }
}

export async function upsertGuardRecord(uid: string, guard: Guard) {
  try {
    await assertOwnedSite(uid, guard.siteId);
    await db
      .insert(guards)
      .values({
        ownerUid: uid,
        guardId: guard.id,
        siteId: guard.siteId,
        callsign: guard.callsign,
        name: guard.name,
        badgeId: guard.badgeId,
        role: guard.role,
        post: guard.post,
        avatarUrl: guard.avatarUrl ?? null,
        initials: guard.initials,
        status: guard.status,
        routeId: guard.routeId,
        cardUid: guard.cardUid ?? null,
        waypointIndex: guard.waypointIndex,
        segmentProgress: guard.segmentProgress,
        posX: guard.position.x,
        posY: guard.position.y,
        batteryPct: guard.batteryPct,
        radioDbm: guard.radioDbm,
        lastCheckInSecAgo: guard.lastCheckInSecAgo,
        checkInIntervalSec: guard.checkInIntervalSec,
        shiftWindow: guard.shiftWindow,
        notes: guard.notes,
      })
      .onConflictDoUpdate({
        target: [guards.ownerUid, guards.guardId],
        set: {
          status: guard.status,
          routeId: guard.routeId,
          cardUid: guard.cardUid ?? null,
          waypointIndex: guard.waypointIndex,
          segmentProgress: guard.segmentProgress,
          lastCheckInSecAgo: guard.lastCheckInSecAgo,
          checkInIntervalSec: guard.checkInIntervalSec,
          notes: guard.notes,
          posX: guard.position.x,
          posY: guard.position.y,
          updatedAt: new Date(),
        },
      });
  } catch (error) {
    console.error('Database query failed in upsertGuardRecord:', error);
    throw new Error('Failed to update guard status.', { cause: error });
  }
}

export async function upsertCheckpointRecord(uid: string, cp: Checkpoint) {
  try {
    await assertOwnedSite(uid, cp.siteId);
    await db
      .insert(checkpoints)
      .values({
        ownerUid: uid,
        checkpointId: cp.id,
        siteId: cp.siteId,
        code: cp.code,
        label: cp.label,
        zone: cp.zone,
        x: cp.x,
        y: cp.y,
        lastScannedSecAgo: cp.lastScannedSecAgo,
        intervalSec: cp.intervalSec,
        lastGuardName: cp.lastGuardName,
        status: cp.status,
      })
      .onConflictDoUpdate({
        target: [checkpoints.ownerUid, checkpoints.checkpointId],
        set: {
          lastScannedSecAgo: cp.lastScannedSecAgo,
          intervalSec: cp.intervalSec,
          lastGuardName: cp.lastGuardName,
          status: cp.status,
          updatedAt: new Date(),
        },
      });
  } catch (error) {
    console.error('Database query failed in upsertCheckpointRecord:', error);
    throw new Error('Failed to save checkpoint scan.', { cause: error });
  }
}

/**
 * Look up a single guard by the UID of the physical tap/NFC card issued to
 * them, scoped to one owner's workspace. Used by the device checkpoint-scan
 * ingestion endpoint to resolve "which guard just tapped this card" without
 * needing the guard's app-level id.
 */
export async function findGuardByCardUid(
  uid: string,
  cardUid: string
): Promise<Guard | null> {
  try {
    const rows = await db
      .select()
      .from(guards)
      .where(and(eq(guards.ownerUid, uid), eq(guards.cardUid, cardUid)))
      .limit(1);
    const g = rows[0];
    if (!g) return null;
    return {
      id: g.guardId,
      callsign: g.callsign,
      name: g.name,
      badgeId: g.badgeId,
      role: g.role,
      siteId: g.siteId,
      post: g.post,
      avatarUrl: g.avatarUrl ?? undefined,
      initials: g.initials,
      status: g.status as GuardStatus,
      routeId: g.routeId,
      cardUid: g.cardUid ?? undefined,
      waypointIndex: g.waypointIndex,
      segmentProgress: g.segmentProgress,
      position: { x: g.posX, y: g.posY },
      batteryPct: g.batteryPct,
      radioDbm: g.radioDbm,
      lastCheckInSecAgo: g.lastCheckInSecAgo,
      checkInIntervalSec: g.checkInIntervalSec,
      shiftWindow: g.shiftWindow,
      notes: g.notes,
    };
  } catch (error) {
    console.error('Database query failed in findGuardByCardUid:', error);
    throw new Error('Failed to look up guard by card UID.', { cause: error });
  }
}

/**
 * Look up a single checkpoint by its human-readable code (e.g. "CP-04"),
 * scoped to one owner's workspace. Checkpoint codes are not guaranteed
 * globally unique by the schema, so this returns the first match within
 * the workspace - keep codes unique per deployment.
 */
export async function findCheckpointByCode(
  uid: string,
  code: string
): Promise<Checkpoint | null> {
  try {
    const rows = await db
      .select()
      .from(checkpoints)
      .where(and(eq(checkpoints.ownerUid, uid), eq(checkpoints.code, code)))
      .limit(1);
    const c = rows[0];
    if (!c) return null;
    return {
      id: c.checkpointId,
      code: c.code,
      label: c.label,
      zone: c.zone,
      siteId: c.siteId,
      x: c.x,
      y: c.y,
      lastScannedSecAgo: c.lastScannedSecAgo,
      intervalSec: c.intervalSec,
      lastGuardName: c.lastGuardName,
      status: c.status as CheckpointStatus,
    };
  } catch (error) {
    console.error('Database query failed in findCheckpointByCode:', error);
    throw new Error('Failed to look up checkpoint by code.', { cause: error });
  }
}

export async function insertIncidentRecord(uid: string, inc: Incident) {
  try {
    await assertOwnedSite(uid, inc.siteId);
    await db
      .insert(incidents)
      .values({
        ownerUid: uid,
        incidentId: inc.id,
        siteId: inc.siteId,
        title: inc.title,
        zone: inc.zone,
        x: inc.x,
        y: inc.y,
        severity: inc.severity,
        status: inc.status,
        reportedAt: inc.reportedAt,
        assignedGuardId: inc.assignedGuardId,
        assignedGuardName: inc.assignedGuardName,
        description: inc.description,
        resolutionNote: inc.resolutionNote ?? null,
        photoEvidence: inc.photoEvidence ?? null,
      })
      .onConflictDoUpdate({
        target: [incidents.ownerUid, incidents.incidentId],
        set: {
          status: inc.status,
          resolutionNote: inc.resolutionNote ?? null,
          updatedAt: new Date(),
        },
      });
  } catch (error) {
    console.error('Database query failed in insertIncidentRecord:', error);
    throw new Error('Failed to persist incident report.', { cause: error });
  }
}

export async function updateIncidentRecordStatus(
  uid: string,
  incidentId: string,
  status: IncidentStatus,
  resolutionNote?: string
) {
  try {
    const [existingIncident] = await db
      .select({ siteId: incidents.siteId })
      .from(incidents)
      .where(and(eq(incidents.ownerUid, uid), eq(incidents.incidentId, incidentId)))
      .limit(1);
    if (!existingIncident) throw new Error('Incident not found or access denied.');
    await assertOwnedSite(uid, existingIncident.siteId);
    await db
      .update(incidents)
      .set({
        status,
        ...(resolutionNote !== undefined ? { resolutionNote } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(eq(incidents.ownerUid, uid), eq(incidents.incidentId, incidentId))
      );
  } catch (error) {
    console.error('Database query failed in updateIncidentRecordStatus:', error);
    throw new Error('Failed to update incident status.', { cause: error });
  }
}

export async function upsertSensorRecord(uid: string, sensor: SensorNode) {
  try {
    await assertOwnedSite(uid, sensor.siteId);
    await db
      .insert(sensors)
      .values({
        ownerUid: uid,
        sensorId: sensor.id,
        siteId: sensor.siteId,
        code: sensor.code,
        label: sensor.label,
        type: sensor.type,
        zone: sensor.zone,
        x: sensor.x,
        y: sensor.y,
        armed: sensor.armed,
      })
      .onConflictDoUpdate({
        target: [sensors.ownerUid, sensors.sensorId],
        set: {
          armed: sensor.armed,
        },
      });
  } catch (error) {
    console.error('Database query failed in upsertSensorRecord:', error);
    throw new Error('Failed to update sensor state.', { cause: error });
  }
}


/**
 * Assigned-site supervisor control for an existing sensor's armed state only.
 * Sensor identity, type, placement and ownership remain immutable here.
 */
export async function setAssignedSensorArmed(
  ownerUid: string,
  actorUid: string,
  siteId: string,
  sensorId: string,
  armed: boolean
): Promise<void> {
  if (!ownerUid || !actorUid || !siteId || !sensorId || sensorId.length > 160 ||
      typeof armed !== 'boolean') {
    throw new Error('A valid sensor and armed state are required.');
  }
  await db.transaction(async (tx) => {
    const [updated] = await tx.update(sensors)
      .set({ armed })
      .where(and(
        eq(sensors.ownerUid, ownerUid),
        eq(sensors.siteId, siteId),
        eq(sensors.sensorId, sensorId),
      ))
      .returning({ sensorId: sensors.sensorId, label: sensors.label });
    if (!updated) throw new Error('Sensor not found at this assigned site.');

    await tx.insert(activityLogs).values({
      ownerUid,
      actorUid,
      logId: randomUUID(),
      siteId,
      timestamp: new Date().toISOString(),
      guardName: actorUid,
      callsign: actorUid.slice(0, 12),
      type: 'ALERT',
      message: `Supervisor ${armed ? 'armed' : 'disarmed'} sensor ${updated.label}.`,
    });
  });
}

export async function upsertPushAlertRecord(uid: string, alert: PushAlert) {
  try {
    await assertOwnedSite(uid, alert.siteId);
    await db
      .insert(pushAlerts)
      .values({
        ownerUid: uid,
        alertId: alert.id,
        siteId: alert.siteId,
        sensorCode: alert.sensorCode,
        sensorType: alert.sensorType,
        zone: alert.zone,
        x: alert.x,
        y: alert.y,
        severity: alert.severity,
        title: alert.title,
        message: alert.message,
        detectedAt: alert.detectedAt,
        targetGuardIds: alert.targetGuardIds,
        targetGuardCallsigns: alert.targetGuardCallsigns,
        acknowledgedByCallsigns: alert.acknowledgedByCallsigns,
        status: alert.status,
        deliveryChannel: alert.deliveryChannel,
      })
      .onConflictDoUpdate({
        target: [pushAlerts.ownerUid, pushAlerts.alertId],
        set: {
          status: alert.status,
          acknowledgedByCallsigns: alert.acknowledgedByCallsigns,
        },
      });
  } catch (error) {
    console.error('Database query failed in upsertPushAlertRecord:', error);
    throw new Error('Failed to update push alert.', { cause: error });
  }
}


/** Acknowledge one active alert at the resolved site; alert content is immutable. */
export async function acknowledgeAssignedAlert(
  ownerUid: string,
  actorUid: string,
  siteId: string,
  alertId: string
): Promise<void> {
  if (!ownerUid || !actorUid || !siteId || !alertId || alertId.length > 160) {
    throw new Error('A valid alert and site are required.');
  }
  await db.transaction(async (tx) => {
    const [updated] = await tx.update(pushAlerts)
      .set({ status: 'ACKNOWLEDGED' })
      .where(and(
        eq(pushAlerts.ownerUid, ownerUid),
        eq(pushAlerts.siteId, siteId),
        eq(pushAlerts.alertId, alertId),
        eq(pushAlerts.status, 'ACTIVE'),
      ))
      .returning({ alertId: pushAlerts.alertId, title: pushAlerts.title });
    if (!updated) throw new Error('Active alert not found at this assigned site.');

    await tx.insert(activityLogs).values({
      ownerUid,
      actorUid,
      logId: randomUUID(),
      siteId,
      timestamp: new Date().toISOString(),
      guardName: actorUid,
      callsign: actorUid.slice(0, 12),
      type: 'ALERT',
      message: `Supervisor acknowledged alert: ${updated.title}.`,
    });
  });
}

export function shiftSchedule(shift: ShiftAssignment) {
  if (shift.startsAt === undefined && shift.endsAt === undefined) return {};
  const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
  if (typeof shift.startsAt !== 'string' || typeof shift.endsAt !== 'string' ||
      !iso.test(shift.startsAt) || !iso.test(shift.endsAt)) {
    throw new Error('Provide both roster dates in UTC.');
  }
  const startsAt = new Date(shift.startsAt);
  const endsAt = new Date(shift.endsAt);
  if (!Number.isFinite(startsAt.getTime()) || !Number.isFinite(endsAt.getTime()) ||
      startsAt.toISOString() !== shift.startsAt || endsAt.toISOString() !== shift.endsAt ||
      endsAt <= startsAt) {
    throw new Error('Roster end must follow a valid roster start.');
  }
  return { startsAt, endsAt };
}

export async function upsertShiftRecord(uid: string, shift: ShiftAssignment) {
  try {
    await assertOwnedSite(uid, shift.siteId);
    const updated = await db
      .insert(shifts)
      .values({
        ownerUid: uid,
        shiftId: shift.id,
        siteId: shift.siteId,
        shiftName: shift.shiftName,
        window: shift.window,
        post: shift.post,
        guardId: shift.guardId,
        guardName: shift.guardName,
        callsign: shift.callsign,
        status: shift.status,
        ...shiftSchedule(shift),
      })
      .onConflictDoUpdate({
        target: [shifts.ownerUid, shifts.shiftId],
        setWhere: and(eq(shifts.siteId, shift.siteId), sql`${shifts.clockedInAt} is null`),
        set: {
          status: shift.status,
          ...shiftSchedule(shift),
        },
      }).returning({ id: shifts.shiftId });
    return updated.length === 1;
  } catch (error) {
    console.error('Database query failed in upsertShiftRecord:', error);
    throw new Error('Failed to update shift assignment.', { cause: error });
  }
}

export async function insertActivityLogRecord(
  uid: string,
  entry: ActivityLogEntry,
  actorUid: string = uid
) {
  try {
    await assertOwnedSite(uid, entry.siteId);
    await db
      .insert(activityLogs)
      .values({
        ownerUid: uid,
        actorUid,
        logId: entry.id,
        siteId: entry.siteId,
        timestamp: entry.timestamp,
        guardName: entry.guardName,
        callsign: entry.callsign,
        type: entry.type,
        message: entry.message,
      })
      .onConflictDoNothing();
  } catch (error) {
    console.error('Database query failed in insertActivityLogRecord:', error);
    throw new Error('Failed to append activity log.', { cause: error });
  }
}

export async function saveMapsBriefingRecord(
  uid: string,
  briefing: {
    siteId: string;
    siteName: string;
    address: string;
    latitude?: number;
    longitude?: number;
    summary: string;
    places: MapsPlaceLink[];
  }
) {
  try {
    await assertOwnedSite(uid, briefing.siteId);
    const rows = await db
      .insert(mapsBriefings)
      .values({
        ownerUid: uid,
        siteId: briefing.siteId,
        siteName: briefing.siteName,
        address: briefing.address,
        latitude: briefing.latitude ?? null,
        longitude: briefing.longitude ?? null,
        summary: briefing.summary,
        places: briefing.places,
      })
      .onConflictDoUpdate({
        target: [mapsBriefings.ownerUid, mapsBriefings.siteId],
        set: {
          siteName: briefing.siteName,
          address: briefing.address,
          latitude: briefing.latitude ?? null,
          longitude: briefing.longitude ?? null,
          summary: briefing.summary,
          places: briefing.places,
          updatedAt: new Date(),
        },
      })
      .returning();

    return rows[0];
  } catch (error) {
    console.error('Database query failed in saveMapsBriefingRecord:', error);
    throw new Error('Failed to persist site Maps briefing.', { cause: error });
  }
}



const VISITOR_PURPOSES: ReadonlySet<VisitorPurpose> = new Set([
  'delivery', 'contractor', 'client_guest', 'inspection', 'maintenance', 'other',
]);

/** Return only the current site's visitor list for the dedicated gatehouse screen. */
export async function listAssignedGatehouseVisitors(ownerUid: string, siteId: string): Promise<VisitorRecord[]> {
  if (!ownerUid || !siteId) throw new Error('A valid site owner and site are required.');
  const rows = await db.select().from(visitorLogs).where(and(
    eq(visitorLogs.ownerUid, ownerUid),
    eq(visitorLogs.siteId, siteId),
  )).orderBy(desc(visitorLogs.createdAt)).limit(200);
  return rows.map((row) => ({
    id: row.visitorId,
    siteId: row.siteId,
    visitorName: row.visitorName,
    company: row.company,
    purpose: row.purpose as VisitorPurpose,
    vehiclePlate: row.vehiclePlate ?? undefined,
    badgeNumber: row.badgeNumber,
    hostPerson: row.hostPerson,
    receptionContactName: row.receptionContactName ?? undefined,
    receptionConfirmedAt: row.receptionConfirmedAt?.toISOString(),
    checkedInAt: row.checkedInAt,
    checkedOutAt: row.checkedOutAt ?? undefined,
    status: row.status as VisitorRecord['status'],
    notes: row.notes ?? undefined,
  }));
}

/** Create a new visitor entry; identity, site, status and timestamps are server-owned. */
export async function checkInAssignedVisitor(
  ownerUid: string,
  actorUid: string,
  siteId: string,
  input: {
    visitorName: string;
    company: string;
    purpose: VisitorPurpose;
    vehiclePlate?: string;
    badgeNumber: string;
    hostPerson: string;
    receptionContactName: string;
    notes?: string;
  }
): Promise<VisitorRecord> {
  const clean = (value: unknown, max: number) =>
    typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;
  if (
    !ownerUid || !actorUid || !siteId ||
    !clean(input.visitorName, 160) || !clean(input.company, 160) ||
    !VISITOR_PURPOSES.has(input.purpose) || !clean(input.badgeNumber, 40) ||
    !clean(input.hostPerson, 160) || !clean(input.receptionContactName, 160) ||
    (input.vehiclePlate != null && (typeof input.vehiclePlate !== 'string' || input.vehiclePlate.length > 40)) ||
    (input.notes != null && (typeof input.notes !== 'string' || input.notes.length > 2000))
  ) throw new Error('Invalid visitor check-in details.');

  const id = randomUUID();
  const checkedInAt = new Date().toISOString();
  const visitor: VisitorRecord = {
    id,
    siteId,
    visitorName: input.visitorName.trim(),
    company: input.company.trim(),
    purpose: input.purpose,
    vehiclePlate: input.vehiclePlate?.trim() || undefined,
    badgeNumber: input.badgeNumber.trim(),
    hostPerson: input.hostPerson.trim(),
    receptionContactName: input.receptionContactName.trim(),
    receptionConfirmedAt: checkedInAt,
    checkedInAt,
    status: 'ON_SITE',
    notes: input.notes?.trim() || undefined,
  };

  await db.transaction(async (tx) => {
    await tx.insert(visitorLogs).values({
      ownerUid,
      visitorId: id,
      siteId,
      visitorName: visitor.visitorName,
      company: visitor.company,
      purpose: visitor.purpose,
      vehiclePlate: visitor.vehiclePlate ?? null,
      badgeNumber: visitor.badgeNumber,
      hostPerson: visitor.hostPerson,
      receptionContactName: visitor.receptionContactName,
      receptionConfirmedAt: new Date(checkedInAt),
      checkedInAt,
      checkedOutAt: null,
      status: 'ON_SITE',
      notes: visitor.notes ?? null,
    });
    await tx.insert(activityLogs).values({
      ownerUid,
      actorUid,
      logId: randomUUID(),
      siteId,
      timestamp: checkedInAt,
      guardName: actorUid,
      callsign: actorUid.slice(0, 12),
      type: 'VISITOR',
      message: `Visitor checked in: ${visitor.visitorName} (badge ${visitor.badgeNumber}).`,
    });
  });
  return visitor;
}

/** Check out only a currently-on-site visitor belonging to this exact owner/site. */
export async function checkOutAssignedVisitor(
  ownerUid: string,
  actorUid: string,
  siteId: string,
  visitorId: string
): Promise<void> {
  if (!ownerUid || !actorUid || !siteId || !visitorId || visitorId.length > 160) {
    throw new Error('Invalid visitor checkout details.');
  }
  const checkedOutAt = new Date().toISOString();
  await db.transaction(async (tx) => {
    const [visitor] = await tx.update(visitorLogs)
      .set({ status: 'CHECKED_OUT', checkedOutAt })
      .where(and(
        eq(visitorLogs.ownerUid, ownerUid),
        eq(visitorLogs.siteId, siteId),
        eq(visitorLogs.visitorId, visitorId),
        eq(visitorLogs.status, 'ON_SITE'),
      ))
      .returning({ visitorName: visitorLogs.visitorName, badgeNumber: visitorLogs.badgeNumber });
    if (!visitor) throw new Error('Visitor not found, not on site, or already checked out.');

    await tx.insert(activityLogs).values({
      ownerUid,
      actorUid,
      logId: randomUUID(),
      siteId,
      timestamp: checkedOutAt,
      guardName: actorUid,
      callsign: actorUid.slice(0, 12),
      type: 'VISITOR',
      message: `Visitor checked out: ${visitor.visitorName} (badge ${visitor.badgeNumber}).`,
    });
  });
}

export async function upsertVisitorRecord(uid: string, visitor: VisitorRecord) {
  try {
    await assertOwnedSite(uid, visitor.siteId);
    await db.insert(visitorLogs).values({
      ownerUid: uid,
      visitorId: visitor.id,
      siteId: visitor.siteId,
      visitorName: visitor.visitorName,
      company: visitor.company,
      purpose: visitor.purpose,
      vehiclePlate: visitor.vehiclePlate ?? null,
      badgeNumber: visitor.badgeNumber,
      hostPerson: visitor.hostPerson,
      receptionContactName: visitor.receptionContactName ?? null,
      receptionConfirmedAt: visitor.receptionConfirmedAt ? new Date(visitor.receptionConfirmedAt) : null,
      checkedInAt: visitor.checkedInAt,
      checkedOutAt: visitor.checkedOutAt ?? null,
      status: visitor.status,
      notes: visitor.notes ?? null,
    }).onConflictDoUpdate({
      target: [visitorLogs.ownerUid, visitorLogs.visitorId],
      set: {
        checkedOutAt: visitor.checkedOutAt ?? null,
        status: visitor.status,
        notes: visitor.notes ?? null,
        receptionContactName: visitor.receptionContactName ?? null,
        receptionConfirmedAt: visitor.receptionConfirmedAt ? new Date(visitor.receptionConfirmedAt) : null,
      },
    });
  } catch (error) {
    console.error('Database query failed in upsertVisitorRecord:', error);
    throw new Error('Failed to save visitor record.', { cause: error });
  }
}

export async function createAssignedPassDown(
  ownerUid: string, actorUid: string, siteId: string, input: Omit<PassDownLogRecord, 'siteId' | 'loggedAt' | 'acknowledged'>
): Promise<PassDownLogRecord> {
  const validText = (value: unknown, max: number) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
  if (!ownerUid || !actorUid || !siteId || !validText(input.id, 160) ||
      !validText(input.shiftWindow, 120) || !validText(input.shiftName, 80) ||
      !validText(input.outgoingGuardName, 160) || !validText(input.outgoingGuardCallsign, 40) ||
      !validText(input.incomingGuardName, 160) || !validText(input.incomingGuardCallsign, 40) ||
      typeof input.keysAccountedFor !== 'boolean' || typeof input.radiosAccountedFor !== 'boolean' ||
      typeof input.equipmentNotes !== 'string' || input.equipmentNotes.length > 4000 ||
      !Array.isArray(input.standingOrders) || input.standingOrders.length > 50 ||
      input.standingOrders.some((item) => typeof item !== 'string' || item.length > 500) ||
      typeof input.openHazards !== 'string' || input.openHazards.length > 4000 ||
      (input.patrolVehicleMileage != null && (!Number.isSafeInteger(input.patrolVehicleMileage) || input.patrolVehicleMileage < 0))) {
    throw new Error('Invalid shift handover details.');
  }
  const record: PassDownLogRecord = { ...input, siteId, loggedAt: new Date().toISOString(), acknowledged: false };
  await db.transaction(async (tx) => {
    await tx.insert(passDownLogs).values({
      ownerUid, passDownId: record.id, siteId, shiftWindow: record.shiftWindow,
      shiftName: record.shiftName, outgoingGuardName: record.outgoingGuardName,
      outgoingGuardCallsign: record.outgoingGuardCallsign, incomingGuardName: record.incomingGuardName,
      incomingGuardCallsign: record.incomingGuardCallsign, keysAccountedFor: record.keysAccountedFor,
      radiosAccountedFor: record.radiosAccountedFor, equipmentNotes: record.equipmentNotes,
      patrolVehicleMileage: record.patrolVehicleMileage ?? null, standingOrders: record.standingOrders,
      openHazards: record.openHazards, acknowledged: false, loggedAt: record.loggedAt,
    });
    await tx.insert(activityLogs).values({
      ownerUid, actorUid, logId: randomUUID(), siteId, timestamp: record.loggedAt,
      guardName: actorUid, callsign: actorUid.slice(0, 12), type: 'PASSDOWN',
      message: `Shift handover submitted for ${record.shiftName} (${record.shiftWindow}).`,
    });
  });
  return record;
}

export async function acknowledgeAssignedPassDown(
  ownerUid: string, actorUid: string, siteId: string, passDownId: string
): Promise<void> {
  if (!ownerUid || !actorUid || !siteId || !passDownId || passDownId.length > 160) throw new Error('Invalid handover identifier.');
  const timestamp = new Date().toISOString();
  await db.transaction(async (tx) => {
    const [updated] = await tx.update(passDownLogs).set({ acknowledged: true })
      .where(and(eq(passDownLogs.ownerUid, ownerUid), eq(passDownLogs.siteId, siteId),
        eq(passDownLogs.passDownId, passDownId), eq(passDownLogs.acknowledged, false)))
      .returning({ shiftName: passDownLogs.shiftName, shiftWindow: passDownLogs.shiftWindow });
    if (!updated) throw new Error('Handover not found or already acknowledged.');
    await tx.insert(activityLogs).values({
      ownerUid, actorUid, logId: randomUUID(), siteId, timestamp,
      guardName: actorUid, callsign: actorUid.slice(0, 12), type: 'PASSDOWN',
      message: `Shift handover acknowledged: ${updated.shiftName} (${updated.shiftWindow}).`,
    });
  });
}
export async function upsertPassDownLogRecord(uid: string, record: PassDownLogRecord) {
  try {
    await assertOwnedSite(uid, record.siteId);
    await db.insert(passDownLogs).values({
      ownerUid: uid,
      passDownId: record.id,
      siteId: record.siteId,
      shiftWindow: record.shiftWindow,
      shiftName: record.shiftName,
      outgoingGuardName: record.outgoingGuardName,
      outgoingGuardCallsign: record.outgoingGuardCallsign,
      incomingGuardName: record.incomingGuardName,
      incomingGuardCallsign: record.incomingGuardCallsign,
      keysAccountedFor: record.keysAccountedFor,
      radiosAccountedFor: record.radiosAccountedFor,
      equipmentNotes: record.equipmentNotes,
      patrolVehicleMileage: record.patrolVehicleMileage ?? null,
      standingOrders: record.standingOrders,
      openHazards: record.openHazards,
      acknowledged: record.acknowledged,
      loggedAt: record.loggedAt,
    }).onConflictDoUpdate({
      target: [passDownLogs.ownerUid, passDownLogs.passDownId],
      set: { acknowledged: record.acknowledged },
    });
  } catch (error) {
    console.error('Database query failed in upsertPassDownLogRecord:', error);
    throw new Error('Failed to save shift handover record.', { cause: error });
  }
}


export async function upsertArmoryWeaponRecord(uid: string, weapon: ArmoryWeaponRecord) {
  if (
    !weapon.id?.trim() || weapon.id.length > 160 ||
    !weapon.siteId?.trim() || weapon.siteId.length > 160 ||
    !weapon.weaponType?.trim() || weapon.weaponType.length > 120 ||
    !weapon.serialNumber?.trim() || weapon.serialNumber.length > 120 ||
    !Number.isSafeInteger(weapon.ammunitionRounds) || weapon.ammunitionRounds < 0 || weapon.ammunitionRounds > 10000 ||
    !Number.isSafeInteger(weapon.magazineCount) || weapon.magazineCount < 0 || weapon.magazineCount > 100 ||
    !['PRISTINE', 'GOOD', 'CLEANING_REQUIRED', 'MAINTENANCE_FLAGGED'].includes(weapon.condition) ||
    !['IN_ARMORY', 'ISSUED'].includes(weapon.status) ||
    typeof weapon.ballisticsVerified !== 'boolean'
  ) throw new Error('Invalid armory weapon details.');

  try {
    await assertOwnedSite(uid, weapon.siteId);
    if (weapon.status === 'ISSUED') {
      if (!weapon.assignedGuardId?.trim()) throw new Error('An issued weapon must be assigned to a guard.');
      const [assignedGuard] = await db.select({ guardId: guards.guardId })
        .from(guards)
        .where(and(
          eq(guards.ownerUid, uid),
          eq(guards.siteId, weapon.siteId),
          eq(guards.guardId, weapon.assignedGuardId),
        ))
        .limit(1);
      if (!assignedGuard) throw new Error('The assigned guard does not belong to this site.');
    } else if (weapon.assignedGuardId) {
      throw new Error('Weapons stored in the armory cannot remain assigned to a guard.');
    }

    const [existingWeapon] = await db.select({
      ballisticsVerified: armoryWeapons.ballisticsVerified,
    }).from(armoryWeapons).where(and(
      eq(armoryWeapons.ownerUid, uid),
      eq(armoryWeapons.weaponId, weapon.id),
    )).limit(1);
    if (weapon.ballisticsVerified && !existingWeapon?.ballisticsVerified) {
      throw new Error('Ballistics verification cannot be self-certified through inventory updates.');
    }
    if (existingWeapon && existingWeapon.ballisticsVerified !== weapon.ballisticsVerified) {
      throw new Error('Ballistics verification status requires a separate authorised audit action.');
    }

    await db.insert(armoryWeapons).values({
      ownerUid: uid, weaponId: weapon.id, siteId: weapon.siteId,
      weaponType: weapon.weaponType, serialNumber: weapon.serialNumber,
      assignedGuardId: weapon.assignedGuardId ?? null,
      assignedGuardName: weapon.assignedGuardName ?? null,
      ammunitionRounds: weapon.ammunitionRounds, magazineCount: weapon.magazineCount,
      condition: weapon.condition, issuedAt: weapon.issuedAt ?? null,
      status: weapon.status, ballisticsVerified: weapon.ballisticsVerified,
      notes: weapon.notes ?? null,
    }).onConflictDoUpdate({
      target: [armoryWeapons.ownerUid, armoryWeapons.weaponId],
      set: {
        siteId: weapon.siteId, weaponType: weapon.weaponType,
        serialNumber: weapon.serialNumber,
        assignedGuardId: weapon.assignedGuardId ?? null,
        assignedGuardName: weapon.assignedGuardName ?? null,
        ammunitionRounds: weapon.ammunitionRounds,
        magazineCount: weapon.magazineCount, condition: weapon.condition,
        issuedAt: weapon.issuedAt ?? null, status: weapon.status,
        ballisticsVerified: weapon.ballisticsVerified, notes: weapon.notes ?? null,
        updatedAt: new Date(),
      },
    });
  } catch (error) {
    console.error('Database query failed in upsertArmoryWeaponRecord:', error);
    throw new Error('Failed to save armory weapon record.', { cause: error });
  }
}

export async function insertArmoryHandoverRecord(uid: string, handover: ArmoryHandoverLog) {
  if (
    !handover.id?.trim() || handover.id.length > 160 ||
    !handover.siteId?.trim() || handover.siteId.length > 160 ||
    !handover.shiftName?.trim() || handover.shiftName.length > 120 ||
    !handover.shiftWindow?.trim() || handover.shiftWindow.length > 80 ||
    !handover.outgoingArmorer?.trim() || handover.outgoingArmorer.length > 160 ||
    !handover.incomingArmorer?.trim() || handover.incomingArmorer.length > 160 ||
    !Number.isSafeInteger(handover.weaponsAccountedTotal) || handover.weaponsAccountedTotal < 0 || handover.weaponsAccountedTotal > 10000 ||
    !Number.isSafeInteger(handover.ammunitionTotalRounds) || handover.ammunitionTotalRounds < 0 || handover.ammunitionTotalRounds > 1000000 ||
    typeof handover.ballisticsAuditPassed !== 'boolean' ||
    typeof handover.notes !== 'string' || handover.notes.length > 4000
  ) throw new Error('Invalid armory handover details.');

  try {
    await assertOwnedSite(uid, handover.siteId);
    await db.insert(armoryHandovers).values({
      ownerUid: uid, handoverId: handover.id, siteId: handover.siteId,
      shiftName: handover.shiftName, shiftWindow: handover.shiftWindow,
      outgoingArmorer: handover.outgoingArmorer,
      incomingArmorer: handover.incomingArmorer,
      weaponsAccountedTotal: handover.weaponsAccountedTotal,
      ammunitionTotalRounds: handover.ammunitionTotalRounds,
      ballisticsAuditPassed: handover.ballisticsAuditPassed,
      loggedAt: handover.loggedAt, notes: handover.notes,
    }).onConflictDoNothing();
  } catch (error) {
    console.error('Database query failed in insertArmoryHandoverRecord:', error);
    throw new Error('Failed to save armory handover record.', { cause: error });
  }
}


/** Append a bounded guard activity entry to the resolved owner/site pair. */
export async function appendAssignedActivity(
  ownerUid: string,
  actorUid: string,
  siteId: string,
  input: { type: 'CHECKIN' | 'DISPATCH' | 'ALERT'; message: string }
): Promise<void> {
  if (!ownerUid || !actorUid || !siteId ||
      !['CHECKIN', 'DISPATCH', 'ALERT'].includes(input.type) ||
      typeof input.message !== 'string' || !input.message.trim() ||
      input.message.trim().length > 1000) {
    throw new Error('Invalid activity entry.');
  }
  const timestamp = new Date().toISOString();
  await db.insert(activityLogs).values({
    ownerUid,
    actorUid,
    logId: randomUUID(),
    siteId,
    timestamp,
    guardName: actorUid,
    callsign: actorUid.slice(0, 12),
    type: input.type,
    message: input.message.trim(),
  });
}

/**
 * Supervisor-only, site-scoped guard telemetry update. The caller can update
 * operational telemetry only; guard identity, role, post, shift and ownership
 * are deliberately immutable through this endpoint.
 */
export async function updateAssignedGuardTelemetry(
  ownerUid: string,
  actorUid: string,
  siteId: string,
  guardId: string,
  patch: {
    status?: 'ON_PATROL' | 'STATIONARY' | 'OVERDUE_CHECKIN' | 'ALERT' | 'OFF_DUTY';
    batteryPct?: number;
    radioDbm?: number;
    lastCheckInSecAgo?: number;
    posX?: number;
    posY?: number;
  }
): Promise<void> {
  if (!ownerUid || !actorUid || !siteId || !guardId || guardId.length > 128) {
    throw new Error('A valid guard and site are required.');
  }
  const values: Record<string, unknown> = { updatedAt: new Date() };
  if (patch.status !== undefined) values.status = patch.status;
  if (patch.batteryPct !== undefined) values.batteryPct = patch.batteryPct;
  if (patch.radioDbm !== undefined) values.radioDbm = patch.radioDbm;
  if (patch.lastCheckInSecAgo !== undefined) values.lastCheckInSecAgo = patch.lastCheckInSecAgo;
  if (patch.posX !== undefined) values.posX = patch.posX;
  if (patch.posY !== undefined) values.posY = patch.posY;
  if (Object.keys(values).length === 1) throw new Error('At least one telemetry field is required.');

  await db.transaction(async (tx) => {
    const updated = await tx.update(guards).set(values).where(and(
      eq(guards.ownerUid, ownerUid),
      eq(guards.siteId, siteId),
      eq(guards.guardId, guardId)
    )).returning({ guardId: guards.guardId, callsign: guards.callsign });
    if (updated.length !== 1) throw new Error('Guard not found at this site.');
    await tx.insert(activityLogs).values({
      ownerUid,
      actorUid,
      logId: randomUUID(),
      siteId,
      timestamp: new Date().toISOString(),
      guardName: actorUid,
      callsign: actorUid.slice(0, 12),
      type: 'DISPATCH',
      message: 'Supervisor updated telemetry/status for guard ' + updated[0].callsign,
    });
  });
}
