import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type {
  IncidentPhoto,
  MapsPlaceLink,
  Point,
  SiteBuilding,
  SiteGate,
} from '../types.ts';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const sites = pgTable(
  'sites',
  {
    pk: serial('pk').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    siteId: text('site_id').notNull(),
    name: text('name').notNull(),
    address: text('address').notNull(),
    timezoneLabel: text('timezone_label').notNull(),
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    buildings: jsonb('buildings').$type<SiteBuilding[]>().notNull(),
    gates: jsonb('gates').$type<SiteGate[]>().notNull(),
    patrolRoutes: jsonb('patrol_routes')
      .$type<{ id: string; name: string; waypoints: Point[] }[]>()
      .notNull(),
    zoneOptions: jsonb('zone_options').$type<string[]>().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('sites_owner_site_idx').on(table.ownerUid, table.siteId)]
);

export const guards = pgTable(
  'guards',
  {
    pk: serial('pk').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    guardId: text('guard_id').notNull(),
    siteId: text('site_id').notNull(),
    callsign: text('callsign').notNull(),
    name: text('name').notNull(),
    badgeId: text('badge_id').notNull(),
    role: text('role').notNull(),
    post: text('post').notNull(),
    avatarUrl: text('avatar_url'),
    initials: text('initials').notNull(),
    status: text('status').notNull(),
    routeId: text('route_id'),
    cardUid: text('card_uid'),
    waypointIndex: integer('waypoint_index').notNull().default(0),
    segmentProgress: doublePrecision('segment_progress').notNull().default(0),
    posX: integer('pos_x').notNull(),
    posY: integer('pos_y').notNull(),
    batteryPct: integer('battery_pct').notNull(),
    radioDbm: integer('radio_dbm').notNull(),
    lastCheckInSecAgo: integer('last_check_in_sec_ago').notNull(),
    checkInIntervalSec: integer('check_in_interval_sec').notNull(),
    shiftWindow: text('shift_window').notNull(),
    notes: text('notes').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('guards_owner_guard_idx').on(table.ownerUid, table.guardId),
    uniqueIndex('guards_owner_card_uid_idx').on(table.ownerUid, table.cardUid),
  ]
);

export const checkpoints = pgTable(
  'checkpoints',
  {
    pk: serial('pk').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    checkpointId: text('checkpoint_id').notNull(),
    siteId: text('site_id').notNull(),
    code: text('code').notNull(),
    label: text('label').notNull(),
    zone: text('zone').notNull(),
    x: integer('x').notNull(),
    y: integer('y').notNull(),
    lastScannedSecAgo: integer('last_scanned_sec_ago').notNull(),
    intervalSec: integer('interval_sec').notNull(),
    lastGuardName: text('last_guard_name').notNull(),
    status: text('status').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('checkpoints_owner_cp_idx').on(table.ownerUid, table.checkpointId),
  ]
);

export const incidents = pgTable(
  'incidents',
  {
    pk: serial('pk').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    incidentId: text('incident_id').notNull(),
    siteId: text('site_id').notNull(),
    title: text('title').notNull(),
    zone: text('zone').notNull(),
    x: integer('x').notNull(),
    y: integer('y').notNull(),
    severity: text('severity').notNull(),
    status: text('status').notNull(),
    reportedAt: text('reported_at').notNull(),
    assignedGuardId: text('assigned_guard_id').notNull(),
    assignedGuardName: text('assigned_guard_name').notNull(),
    description: text('description').notNull(),
    resolutionNote: text('resolution_note'),
    photoEvidence: jsonb('photo_evidence').$type<IncidentPhoto[]>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('incidents_owner_inc_idx').on(table.ownerUid, table.incidentId),
  ]
);

export const sensors = pgTable(
  'sensors',
  {
    pk: serial('pk').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    sensorId: text('sensor_id').notNull(),
    siteId: text('site_id').notNull(),
    code: text('code').notNull(),
    label: text('label').notNull(),
    type: text('type').notNull(),
    zone: text('zone').notNull(),
    x: integer('x').notNull(),
    y: integer('y').notNull(),
    armed: boolean('armed').notNull().default(true),
  },
  (table) => [
    uniqueIndex('sensors_owner_sensor_idx').on(table.ownerUid, table.sensorId),
  ]
);

export const pushAlerts = pgTable(
  'push_alerts',
  {
    pk: serial('pk').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    alertId: text('alert_id').notNull(),
    siteId: text('site_id').notNull(),
    sensorCode: text('sensor_code').notNull(),
    sensorType: text('sensor_type').notNull(),
    zone: text('zone').notNull(),
    x: integer('x').notNull(),
    y: integer('y').notNull(),
    severity: text('severity').notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    detectedAt: text('detected_at').notNull(),
    targetGuardIds: jsonb('target_guard_ids').$type<string[]>().notNull(),
    targetGuardCallsigns: jsonb('target_guard_callsigns')
      .$type<string[]>()
      .notNull(),
    acknowledgedByCallsigns: jsonb('acknowledged_by_callsigns')
      .$type<string[]>()
      .notNull(),
    status: text('status').notNull(),
    deliveryChannel: text('delivery_channel').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('push_alerts_owner_alert_idx').on(table.ownerUid, table.alertId),
  ]
);

export const shifts = pgTable(
  'shifts',
  {
    pk: serial('pk').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    shiftId: text('shift_id').notNull(),
    siteId: text('site_id').notNull(),
    shiftName: text('shift_name').notNull(),
    window: text('window').notNull(),
    post: text('post').notNull(),
    guardId: text('guard_id').notNull(),
    guardName: text('guard_name').notNull(),
    callsign: text('callsign').notNull(),
    status: text('status').notNull(),
  },
  (table) => [
    uniqueIndex('shifts_owner_shift_idx').on(table.ownerUid, table.shiftId),
  ]
);

/** The forward-looking weekly schedule (who covers which post on which
 * day of the week) — separate from `shifts`, which tracks who is
 * live/on-shift right now with Clock In / Complete Shift actions. */
export const weeklyRoster = pgTable(
  'weekly_roster',
  {
    pk: serial('pk').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    entryId: text('entry_id').notNull(),
    siteId: text('site_id').notNull(),
    dayOfWeek: text('day_of_week').notNull(),
    shiftName: text('shift_name').notNull(),
    post: text('post').notNull(),
    guardId: text('guard_id').notNull(),
    guardName: text('guard_name').notNull(),
    callsign: text('callsign').notNull(),
    routeId: text('route_id'),
  },
  (table) => [
    uniqueIndex('weekly_roster_owner_entry_idx').on(
      table.ownerUid,
      table.entryId
    ),
  ]
);

export const activityLogs = pgTable(
  'activity_logs',
  {
    pk: serial('pk').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    logId: text('log_id').notNull(),
    siteId: text('site_id').notNull(),
    timestamp: text('timestamp').notNull(),
    guardName: text('guard_name').notNull(),
    callsign: text('callsign').notNull(),
    type: text('type').notNull(),
    message: text('message').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('activity_logs_owner_log_idx').on(table.ownerUid, table.logId),
  ]
);

export const mapsBriefings = pgTable(
  'maps_briefings',
  {
    pk: serial('pk').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    siteId: text('site_id').notNull(),
    siteName: text('site_name').notNull(),
    address: text('address').notNull(),
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    summary: text('summary').notNull(),
    places: jsonb('places').$type<MapsPlaceLink[]>().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('maps_briefings_owner_site_idx').on(
      table.ownerUid,
      table.siteId
    ),
  ]
);

export const visitorLogs = pgTable(
  'visitor_logs',
  {
    pk: serial('pk').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    visitorId: text('visitor_id').notNull(),
    siteId: text('site_id').notNull(),
    visitorName: text('visitor_name').notNull(),
    company: text('company').notNull(),
    purpose: text('purpose').notNull(),
    vehiclePlate: text('vehicle_plate'),
    badgeNumber: text('badge_number').notNull(),
    hostPerson: text('host_person').notNull(),
    checkedInAt: text('checked_in_at').notNull(),
    checkedOutAt: text('checked_out_at'),
    status: text('status').notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('visitor_logs_owner_visitor_idx').on(
      table.ownerUid,
      table.visitorId
    ),
  ]
);

export const passDownLogs = pgTable(
  'pass_down_logs',
  {
    pk: serial('pk').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    passDownId: text('pass_down_id').notNull(),
    siteId: text('site_id').notNull(),
    shiftWindow: text('shift_window').notNull(),
    shiftName: text('shift_name').notNull(),
    outgoingGuardName: text('outgoing_guard_name').notNull(),
    outgoingGuardCallsign: text('outgoing_guard_callsign').notNull(),
    incomingGuardName: text('incoming_guard_name').notNull(),
    incomingGuardCallsign: text('incoming_guard_callsign').notNull(),
    keysAccountedFor: boolean('keys_accounted_for').notNull().default(true),
    radiosAccountedFor: boolean('radios_accounted_for').notNull().default(true),
    equipmentNotes: text('equipment_notes').notNull(),
    patrolVehicleMileage: integer('patrol_vehicle_mileage'),
    standingOrders: jsonb('standing_orders').$type<string[]>().notNull(),
    openHazards: text('open_hazards').notNull(),
    acknowledged: boolean('acknowledged').notNull().default(false),
    loggedAt: text('logged_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('pass_down_logs_owner_pd_idx').on(
      table.ownerUid,
      table.passDownId
    ),
  ]
);

export const usersRelations = relations(users, ({ many }) => ({
  sites: many(sites),
  guards: many(guards),
  checkpoints: many(checkpoints),
  incidents: many(incidents),
  sensors: many(sensors),
  pushAlerts: many(pushAlerts),
  shifts: many(shifts),
  activityLogs: many(activityLogs),
  mapsBriefings: many(mapsBriefings),
  visitorLogs: many(visitorLogs),
  passDownLogs: many(passDownLogs),
}));
