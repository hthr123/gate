import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  customType,
  doublePrecision,
  foreignKey,
  integer,
  index,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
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
  verifiedGoogleSignInAt: timestamp('verified_google_sign_in_at', { withTimezone: true }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});


export const companies = pgTable(
  'companies',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    legalName: text('legal_name'),
    registrationNumber: text('registration_number'),
    defaultCurrency: text('default_currency').notNull().default('USD'),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('companies_registration_number_idx')
      .on(table.registrationNumber)
      .where(sql`${table.registrationNumber} IS NOT NULL`),
  ]
);

export const companyCurrencies = pgTable(
  'company_currencies',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id').notNull().references(() => companies.id, { onDelete: 'cascade' }),
    currencyCode: text('currency_code').notNull(),
    isEnabled: boolean('is_enabled').notNull().default(true),
    isDefault: boolean('is_default').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('company_currencies_company_code_idx').on(table.companyId, table.currencyCode),
    uniqueIndex('company_currencies_one_default_idx').on(table.companyId).where(sql`${table.isDefault} = true`),
  ]
);

export const clients = pgTable(
  'clients',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    legalName: text('legal_name'),
    contactEmail: text('contact_email'),
    contactPhone: text('contact_phone'),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('clients_company_name_idx').on(table.companyId, table.name),
    unique('clients_id_company_idx').on(table.id, table.companyId),
  ]
);

export const companyMemberships = pgTable(
  'company_memberships',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id').notNull().references(() => companies.id, { onDelete: 'cascade' }),
    userUid: text('user_uid').notNull().references(() => users.uid, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('company_memberships_company_user_idx').on(table.companyId, table.userUid),
  ]
);

export const companyMembershipEvents = pgTable(
  'company_membership_events',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id').notNull().references(() => companies.id, { onDelete: 'cascade' }),
    membershipId: integer('membership_id').references(() => companyMemberships.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    actorUid: text('actor_uid').references(() => users.uid, { onDelete: 'set null' }),
    targetUid: text('target_uid').references(() => users.uid, { onDelete: 'set null' }),
    role: text('role').notNull(),
    occurredAt: timestamp('occurred_at').defaultNow().notNull(),
  },
  (table) => [
    check('company_membership_events_action_check', sql`${table.action} IN ('assigned', 'revoked')`),
    check('company_membership_events_role_check', sql`${table.role} IN ('company_owner', 'system_admin', 'operations_manager', 'area_manager', 'hr_officer', 'finance_officer', 'dispatcher')`),
    index('company_membership_events_company_time_idx').on(table.companyId, table.occurredAt),
  ]
);

export const companyMemberInvites = pgTable(
  'company_member_invites',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id').notNull().references(() => companies.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    displayName: text('display_name'),
    role: text('role').notNull(),
    status: text('status').notNull().default('pending'),
    tokenHash: text('token_hash').notNull().unique(),
    invitedByUid: text('invited_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    invitedAt: timestamp('invited_at').defaultNow().notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    acceptedUid: text('accepted_uid').references(() => users.uid, { onDelete: 'set null' }),
  },
  (table) => [
    check('company_member_invites_status_check', sql`${table.status} IN ('pending', 'accepted', 'revoked')`),
    check('company_member_invites_role_check', sql`${table.role} IN ('system_admin', 'operations_manager', 'area_manager', 'hr_officer', 'finance_officer', 'dispatcher')`),
    uniqueIndex('company_member_invites_company_email_pending_idx')
      .on(table.companyId, sql`lower(${table.email})`)
      .where(sql`${table.status} = 'pending'`),
    index('company_member_invites_company_idx').on(table.companyId),
  ]
);

export const clientMemberships = pgTable(
  'client_memberships',
  {
    id: serial('id').primaryKey(),
    clientId: integer('client_id').notNull().references(() => clients.id, { onDelete: 'cascade' }),
    userUid: text('user_uid').notNull().references(() => users.uid, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('client_memberships_client_user_idx').on(table.clientId, table.userUid),
  ]
);

export const siteAssignments = pgTable(
  'site_assignments',
  {
    id: serial('id').primaryKey(),
    sitePk: integer('site_pk').notNull().references(() => sites.pk, { onDelete: 'cascade' }),
    userUid: text('user_uid').notNull().references(() => users.uid, { onDelete: 'cascade' }),
    assignedByUid: text('assigned_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    revokedByUid: text('revoked_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    revokedAt: timestamp('revoked_at'),
    role: text('role').notNull(),
    status: text('status').notNull().default('active'),
    assignedAt: timestamp('assigned_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    lastHeartbeatAt: timestamp('last_heartbeat_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('site_assignments_site_user_idx').on(table.sitePk, table.userUid),
  ]
);

export const siteAssignmentEvents = pgTable(
  'site_assignment_events',
  {
    id: serial('id').primaryKey(),
    assignmentId: integer('assignment_id').notNull().references(() => siteAssignments.id, { onDelete: 'cascade' }),
    action: text('action').notNull(),
    actorUid: text('actor_uid').references(() => users.uid, { onDelete: 'set null' }),
    targetUid: text('target_uid').references(() => users.uid, { onDelete: 'set null' }),
    role: text('role').notNull(),
    occurredAt: timestamp('occurred_at').defaultNow().notNull(),
  },
  (table) => [
    check('site_assignment_events_action_check', sql`${table.action} IN ('assigned', 'revoked')`),
    check('site_assignment_events_role_check', sql`${table.role} IN ('site_supervisor', 'guard')`),
    index('site_assignment_events_assignment_time_idx').on(table.assignmentId, table.occurredAt),
  ]
);

export const sites = pgTable(
  'sites',
  {
    pk: serial('pk').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    companyId: integer('company_id').references(() => companies.id, { onDelete: 'restrict' }),
    clientId: integer('client_id'),
    siteId: text('site_id').notNull(),
    name: text('name').notNull(),
    address: text('address').notNull(),
    timezoneLabel: text('timezone_label').notNull(),
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    buildings: jsonb('buildings').$type<SiteBuilding[]>().notNull(),
    gates: jsonb('gates').$type<SiteGate[]>().notNull(),
    patrolRoutes: jsonb('patrol_routes')
      .$type<{ id: string; name: string; waypoints: Point[]; checkpointIds?: string[] }[]>()
      .notNull(),
    zoneOptions: jsonb('zone_options').$type<string[]>().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('sites_owner_site_idx').on(table.ownerUid, table.siteId),
    check('sites_client_requires_company_check', sql`${table.clientId} IS NULL OR ${table.companyId} IS NOT NULL`),
    foreignKey({
      name: 'sites_client_company_fk',
      columns: [table.clientId, table.companyId],
      foreignColumns: [clients.id, clients.companyId],
    }).onDelete('restrict'),
  ]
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
    lastVerifiedScanAt: timestamp('last_verified_scan_at', { withTimezone: true }),
    intervalSec: integer('interval_sec').notNull(),
    lastGuardName: text('last_guard_name').notNull(),
    status: text('status').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('checkpoints_owner_cp_idx').on(table.ownerUid, table.checkpointId),
  ]
);


export const checkpointCredentials = pgTable(
  'checkpoint_credentials',
  {
    id: serial('id').primaryKey(),
    ownerUid: text('owner_uid').notNull().references(() => users.uid, { onDelete: 'cascade' }),
    siteId: text('site_id').notNull(),
    checkpointId: text('checkpoint_id').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    createdByUid: text('created_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    revokedAt: timestamp('revoked_at'),
  },
  (table) => [
    index('checkpoint_credentials_owner_site_checkpoint_idx').on(table.ownerUid, table.siteId, table.checkpointId),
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
    startsAt: timestamp('starts_at', { withTimezone: true }),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    assignmentId: integer('assignment_id').references(() => siteAssignments.id, { onDelete: 'set null' }),
    clockedInAt: timestamp('clocked_in_at', { withTimezone: true }),
    clockedOutAt: timestamp('clocked_out_at', { withTimezone: true }),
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
    index('shifts_status_starts_idx').on(table.status, table.startsAt),
  ]
);

export const activityLogs = pgTable(
  'activity_logs',
  {
    pk: serial('pk').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    actorUid: text('actor_uid').references(() => users.uid, { onDelete: 'set null' }),
    logId: text('log_id').notNull(),
    siteId: text('site_id').notNull(),
    timestamp: text('timestamp').notNull(),
    verifiedCheckpointId: text('verified_checkpoint_id'),
    guardName: text('guard_name').notNull(),
    callsign: text('callsign').notNull(),
    type: text('type').notNull(),
    message: text('message').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('activity_logs_owner_log_idx').on(table.ownerUid, table.logId),
    index('activity_verified_patrol_idx').on(table.ownerUid, table.siteId, table.actorUid, table.timestamp)
      .where(sql`${table.verifiedCheckpointId} is not null`),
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
    receptionContactName: text('reception_contact_name'),
    receptionConfirmedAt: timestamp('reception_confirmed_at'),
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


export const registeredVehicles = pgTable(
  'registered_vehicles',
  {
    id: serial('id').primaryKey(),
    ownerUid: text('owner_uid').notNull().references(() => users.uid, { onDelete: 'cascade' }),
    siteId: text('site_id').notNull(),
    plateNumber: text('plate_number').notNull(),
    plateNormalized: text('plate_normalized').notNull(),
    make: text('make').notNull(),
    model: text('model').notNull(),
    colour: text('colour').notNull(),
    registeredOwner: text('registered_owner').notNull(),
    organisation: text('organisation'),
    authorisedDrivers: jsonb('authorised_drivers').$type<string[]>().notNull().default([]),
    photographUrl: text('photograph_url'),
    status: text('status').notNull().default('active'),
    validFrom: timestamp('valid_from'),
    validUntil: timestamp('valid_until'),
    notes: text('notes'),
    createdByUid: text('created_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    updatedByUid: text('updated_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('registered_vehicles_owner_site_plate_idx').on(table.ownerUid, table.siteId, table.plateNormalized),
    index('registered_vehicles_owner_site_status_idx').on(table.ownerUid, table.siteId, table.status),
    check('registered_vehicles_status_check', sql`${table.status} IN ('active', 'suspended', 'expired')`),
  ]
);

const bytea = customType<{ data: Buffer }>({
  dataType: () => 'bytea',
});

export const vehiclePhotographs = pgTable('vehicle_photographs', {
  vehicleId: integer('vehicle_id').primaryKey().references(() => registeredVehicles.id, { onDelete: 'cascade' }),
  image: bytea('image').notNull(),
}, table => [
  check('vehicle_photographs_image_size_check', sql`octet_length(${table.image}) BETWEEN 4 AND 1048576`),
]);

export const vehicleMovements = pgTable(
  'vehicle_movements',
  {
    id: serial('id').primaryKey(),
    ownerUid: text('owner_uid').notNull().references(() => users.uid, { onDelete: 'cascade' }),
    siteId: text('site_id').notNull(),
    vehicleId: integer('vehicle_id').references(() => registeredVehicles.id, { onDelete: 'set null' }),
    plateNumber: text('plate_number').notNull(),
    direction: text('direction').notNull(),
    decision: text('decision').notNull(),
    driverName: text('driver_name').notNull(),
    driverVerified: boolean('driver_verified').notNull().default(false),
    visitorName: text('visitor_name'),
    hostPerson: text('host_person'),
    purpose: text('purpose'),
    authorisedByUid: text('authorised_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    actorUid: text('actor_uid').references(() => users.uid, { onDelete: 'set null' }),
    occurredAt: timestamp('occurred_at').defaultNow().notNull(),
    notes: text('notes'),
  },
  (table) => [
    index('vehicle_movements_owner_site_time_idx').on(table.ownerUid, table.siteId, table.occurredAt),
    check('vehicle_movements_direction_check', sql`${table.direction} IN ('entry', 'exit')`),
    check('vehicle_movements_decision_check', sql`${table.decision} IN ('registered', 'temporary_approved', 'denied', 'exit_recorded')`),
  ]
);


export const temporaryVehicleAuthorisations = pgTable(
  'temporary_vehicle_authorisations',
  {
    id: serial('id').primaryKey(),
    ownerUid: text('owner_uid').notNull().references(() => users.uid, { onDelete: 'cascade' }),
    siteId: text('site_id').notNull(),
    plateNumber: text('plate_number').notNull(),
    plateNormalized: text('plate_normalized').notNull(),
    driverName: text('driver_name').notNull(),
    visitorName: text('visitor_name'),
    hostPerson: text('host_person').notNull(),
    purpose: text('purpose').notNull(),
    receptionContactName: text('reception_contact_name').notNull(),
    approvalMethod: text('approval_method').notNull().default('phone'),
    approvedByUid: text('approved_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    status: text('status').notNull().default('active'),
    validFrom: timestamp('valid_from').defaultNow().notNull(),
    validUntil: timestamp('valid_until').notNull(),
    entriesAllowed: integer('entries_allowed').notNull().default(1),
    entriesUsed: integer('entries_used').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('temporary_vehicle_auth_owner_site_plate_idx').on(table.ownerUid, table.siteId, table.plateNormalized, table.status),
    check('temporary_vehicle_auth_method_check', sql`${table.approvalMethod} IN ('phone', 'digital')`),
    check('temporary_vehicle_auth_status_check', sql`${table.status} IN ('active', 'revoked', 'used', 'expired')`),
    check('temporary_vehicle_auth_entries_check', sql`${table.entriesAllowed} BETWEEN 1 AND 10 AND ${table.entriesUsed} >= 0 AND ${table.entriesUsed} <= ${table.entriesAllowed}`),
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


export const armoryWeapons = pgTable(
  'armory_weapons',
  {
    pk: serial('pk').primaryKey(),
    ownerUid: text('owner_uid').notNull().references(() => users.uid, { onDelete: 'cascade' }),
    weaponId: text('weapon_id').notNull(),
    siteId: text('site_id').notNull(),
    weaponType: text('weapon_type').notNull(),
    serialNumber: text('serial_number').notNull(),
    assignedGuardId: text('assigned_guard_id'),
    assignedGuardName: text('assigned_guard_name'),
    ammunitionRounds: integer('ammunition_rounds').notNull().default(0),
    magazineCount: integer('magazine_count').notNull().default(0),
    condition: text('condition').notNull(),
    issuedAt: text('issued_at'),
    status: text('status').notNull(),
    ballisticsVerified: boolean('ballistics_verified').notNull().default(false),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('armory_weapons_owner_weapon_idx').on(table.ownerUid, table.weaponId),
    uniqueIndex('armory_weapons_owner_serial_idx').on(table.ownerUid, table.serialNumber),
  ]
);

export const armoryHandovers = pgTable(
  'armory_handovers',
  {
    pk: serial('pk').primaryKey(),
    ownerUid: text('owner_uid').notNull().references(() => users.uid, { onDelete: 'cascade' }),
    handoverId: text('handover_id').notNull(),
    siteId: text('site_id').notNull(),
    shiftName: text('shift_name').notNull(),
    shiftWindow: text('shift_window').notNull(),
    outgoingArmorer: text('outgoing_armorer').notNull(),
    incomingArmorer: text('incoming_armorer').notNull(),
    weaponsAccountedTotal: integer('weapons_accounted_total').notNull(),
    ammunitionTotalRounds: integer('ammunition_total_rounds').notNull(),
    ballisticsAuditPassed: boolean('ballistics_audit_passed').notNull(),
    loggedAt: text('logged_at').notNull(),
    notes: text('notes').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('armory_handovers_owner_handover_idx').on(table.ownerUid, table.handoverId),
  ]
);

export const companiesRelations = relations(companies, ({ many }) => ({
  currencies: many(companyCurrencies),
  clients: many(clients),
  memberships: many(companyMemberships),
  membershipEvents: many(companyMembershipEvents),
}));

export const clientsRelations = relations(clients, ({ one, many }) => ({
  company: one(companies, { fields: [clients.companyId], references: [companies.id] }),
  memberships: many(clientMemberships),
}));

export const usersRelations = relations(users, ({ many }) => ({
  companyMemberships: many(companyMemberships),
  clientMemberships: many(clientMemberships),
  siteAssignments: many(siteAssignments),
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
  armoryWeapons: many(armoryWeapons),
  armoryHandovers: many(armoryHandovers),
}));

export const guardCardCredentials = pgTable('guard_card_credentials', {
  assignmentId: integer('assignment_id').primaryKey().references(() => siteAssignments.id, { onDelete: 'cascade' }),
  assignmentVersion: text('assignment_version').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
});

export const checkpointReaders = pgTable('checkpoint_readers', {
  id: serial('id').primaryKey(),
  sitePk: integer('site_pk').notNull().references(() => sites.pk, { onDelete: 'cascade' }),
  checkpointPk: integer('checkpoint_pk').notNull().references(() => checkpoints.pk, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
}, table => [
  uniqueIndex('checkpoint_readers_site_checkpoint_idx').on(table.sitePk, table.checkpointPk),
]);
