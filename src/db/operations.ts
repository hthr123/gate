import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  activityLogs,
  checkpoints,
  guards,
  incidents,
  mapsBriefings,
  pushAlerts,
  sensors,
  shifts,
  sites,
  weeklyRoster,
} from './schema.ts';
import type {
  ActivityLogEntry,
  Checkpoint,
  CheckpointStatus,
  DayOfWeek,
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
  WeeklyRosterEntry,
} from '../types.ts';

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
  weeklyRoster?: WeeklyRosterEntry[];
}

/** True when a Postgres error is "relation does not exist" (42P01) —
 * i.e. the weekly_roster table hasn't been migrated into this database
 * yet. Callers use this to degrade gracefully (empty list / clear
 * error) instead of taking down the whole workspace load. */
function isMissingTableError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === '42P01'
  );
}

/** Loaded separately from the main workspace Promise.all so that a
 * not-yet-migrated weekly_roster table degrades to an empty list
 * instead of failing the whole workspace load. */
export async function loadWeeklyRosterForUser(
  uid: string
): Promise<WeeklyRosterEntry[]> {
  try {
    const rows = await db
      .select()
      .from(weeklyRoster)
      .where(eq(weeklyRoster.ownerUid, uid));
    return rows.map((r) => ({
      id: r.entryId,
      siteId: r.siteId as SiteId,
      dayOfWeek: r.dayOfWeek as DayOfWeek,
      shiftName: r.shiftName as 'Morning' | 'Swing' | 'Night',
      post: r.post,
      guardId: r.guardId,
      guardName: r.guardName,
      callsign: r.callsign,
      routeId: r.routeId ?? null,
    }));
  } catch (error) {
    if (isMissingTableError(error)) return [];
    console.error('Database query failed in loadWeeklyRosterForUser:', error);
    throw new Error('Failed to load weekly roster.', { cause: error });
  }
}

export async function upsertWeeklyRosterEntry(
  uid: string,
  entry: WeeklyRosterEntry
) {
  try {
    await db
      .insert(weeklyRoster)
      .values({
        ownerUid: uid,
        entryId: entry.id,
        siteId: entry.siteId,
        dayOfWeek: entry.dayOfWeek,
        shiftName: entry.shiftName,
        post: entry.post,
        guardId: entry.guardId,
        guardName: entry.guardName,
        callsign: entry.callsign,
        routeId: entry.routeId ?? null,
      })
      .onConflictDoUpdate({
        target: [weeklyRoster.ownerUid, weeklyRoster.entryId],
        set: {
          siteId: entry.siteId,
          dayOfWeek: entry.dayOfWeek,
          shiftName: entry.shiftName,
          post: entry.post,
          guardId: entry.guardId,
          guardName: entry.guardName,
          callsign: entry.callsign,
          routeId: entry.routeId ?? null,
        },
      });
  } catch (error) {
    if (isMissingTableError(error)) {
      throw new Error(
        'Weekly roster table has not been set up on this database yet — run the drizzle migration (npm run db:push) first.'
      );
    }
    console.error('Database query failed in upsertWeeklyRosterEntry:', error);
    throw new Error('Failed to update weekly roster entry.', { cause: error });
  }
}

export async function deleteWeeklyRosterEntry(uid: string, entryId: string) {
  try {
    await db
      .delete(weeklyRoster)
      .where(
        and(eq(weeklyRoster.ownerUid, uid), eq(weeklyRoster.entryId, entryId))
      );
  } catch (error) {
    if (isMissingTableError(error)) return;
    console.error('Database query failed in deleteWeeklyRosterEntry:', error);
    throw new Error('Failed to delete weekly roster entry.', { cause: error });
  }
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
        lastScannedSecAgo: c.lastScannedSecAgo,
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
    };
  } catch (error) {
    console.error('Database query failed in loadWorkspaceForUser:', error);
    throw new Error('Failed to load operational workspace.', { cause: error });
  }
}

export async function bootstrapWorkspaceForUser(
  uid: string,
  payload: WorkspacePayload,
  reset = false
) {
  try {
    await db.transaction(async (tx) => {
      if (reset) {
        await tx.delete(activityLogs).where(eq(activityLogs.ownerUid, uid));
        await tx.delete(pushAlerts).where(eq(pushAlerts.ownerUid, uid));
        await tx.delete(shifts).where(eq(shifts.ownerUid, uid));
        await tx.delete(sensors).where(eq(sensors.ownerUid, uid));
        await tx.delete(incidents).where(eq(incidents.ownerUid, uid));
        await tx.delete(checkpoints).where(eq(checkpoints.ownerUid, uid));
        await tx.delete(guards).where(eq(guards.ownerUid, uid));
        await tx.delete(sites).where(eq(sites.ownerUid, uid));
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
            }))
          )
          .onConflictDoNothing();
      }

      if (payload.activity.length > 0) {
        await tx
          .insert(activityLogs)
          .values(
            payload.activity.slice(0, 40).map((l) => ({
              ownerUid: uid,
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

export async function upsertPushAlertRecord(uid: string, alert: PushAlert) {
  try {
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

export async function upsertShiftRecord(uid: string, shift: ShiftAssignment) {
  try {
    await db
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
      })
      .onConflictDoUpdate({
        target: [shifts.ownerUid, shifts.shiftId],
        set: {
          status: shift.status,
        },
      });
  } catch (error) {
    console.error('Database query failed in upsertShiftRecord:', error);
    throw new Error('Failed to update shift assignment.', { cause: error });
  }
}

export async function insertActivityLogRecord(
  uid: string,
  entry: ActivityLogEntry
) {
  try {
    await db
      .insert(activityLogs)
      .values({
        ownerUid: uid,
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
