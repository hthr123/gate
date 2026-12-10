export type SiteId = string;

export type NavTab =
  | 'live'
  | 'roster'
  | 'checkpoints'
  | 'incidents'
  | 'alerts'
  | 'shifts'
  | 'reports'
  | 'organisation'
  | 'control-room'
  | 'passdown'
  | 'visitors'
  | 'vehicles'
  | 'gatehouse'
  | 'armory';

export enum GuardStatus {
  ON_PATROL = 'ON_PATROL',
  STATIONARY = 'STATIONARY',
  OVERDUE_CHECKIN = 'OVERDUE_CHECKIN',
  ALERT = 'ALERT',
  OFF_DUTY = 'OFF_DUTY',
}

export enum CheckpointStatus {
  VERIFIED = 'VERIFIED',
  DUE_SOON = 'DUE_SOON',
  OVERDUE = 'OVERDUE',
}

export enum IncidentSeverity {
  CRITICAL = 'CRITICAL',
  HIGH = 'HIGH',
  MEDIUM = 'MEDIUM',
  LOW = 'LOW',
}

export enum IncidentStatus {
  OPEN = 'OPEN',
  INVESTIGATING = 'INVESTIGATING',
  RESOLVED = 'RESOLVED',
}

export type ShiftStatus = 'ACTIVE' | 'SCHEDULED' | 'COMPLETED';

export type SensorType = 'MOTION_SENSOR' | 'PERIMETER_BREACH' | 'DOOR_CONTACT';

export type PushAlertStatus = 'ACTIVE' | 'ACKNOWLEDGED' | 'DISMISSED';

export interface SensorNode {
  id: string;
  code: string;
  label: string;
  type: SensorType;
  zone: string;
  siteId: SiteId;
  x: number;
  y: number;
  armed: boolean;
}

export interface PushAlert {
  id: string;
  siteId: SiteId;
  sensorCode: string;
  sensorType: SensorType | 'ROSTER' | 'PATROL';
  zone: string;
  x: number;
  y: number;
  severity: 'CRITICAL' | 'HIGH';
  title: string;
  message: string;
  detectedAt: string;
  targetGuardIds: string[];
  targetGuardCallsigns: string[];
  acknowledgedByCallsigns: string[];
  status: PushAlertStatus;
  deliveryChannel: 'IN_APP_AND_PUSH' | 'IN_APP_ONLY';
}

export interface Point {
  x: number;
  y: number;
}

export interface SiteBuilding {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  kind: 'warehouse' | 'tower' | 'gatehouse' | 'medical' | 'parking';
}

export interface SiteGate {
  id: string;
  label: string;
  x: number;
  y: number;
  orientation: 'horizontal' | 'vertical';
}

export interface SiteConfig {
  id: SiteId;
  name: string;
  address: string;
  timezoneLabel: string;
  latitude?: number;
  longitude?: number;
  buildings: SiteBuilding[];
  gates: SiteGate[];
  patrolRoutes: {
    id: string;
    name: string;
    waypoints: Point[];
    checkpointIds?: string[];
  }[];
  zoneOptions: string[];
}

export interface MapsPlaceLink {
  title: string;
  uri: string;
  placeId?: string;
  snippets?: string[];
}

export interface SiteMapsBriefing {
  siteId: SiteId;
  siteName: string;
  address: string;
  latitude?: number;
  longitude?: number;
  summary: string;
  places: MapsPlaceLink[];
  updatedAt: string;
}

export interface Guard {
  id: string;
  callsign: string;
  name: string;
  badgeId: string;
  role: string;
  siteId: SiteId;
  post: string;
  avatarUrl?: string;
  initials: string;
  status: GuardStatus;
  routeId: string | null;
  waypointIndex: number;
  segmentProgress: number;
  position: Point;
  /** UID of the physical tap/NFC card issued to this guard, used to match
   * scan events posted by a real checkpoint reader to this guard. Not set
   * for guards who haven't been issued a card yet. */
  cardUid?: string;
  batteryPct: number;
  radioDbm: number;
  lastCheckInSecAgo: number;
  checkInIntervalSec: number;
  shiftWindow: string;
  notes: string;
}

export interface Checkpoint {
  id: string;
  code: string;
  label: string;
  zone: string;
  siteId: SiteId;
  x: number;
  y: number;
  lastScannedSecAgo: number;
  lastVerifiedScanAt?: string | null;
  intervalSec: number;
  lastGuardName: string;
  status: CheckpointStatus;
}

export interface IncidentPhoto {
  id: string;
  name: string;
  dataUrl: string;
  sizeLabel: string;
}

export interface Incident {
  id: string;
  siteId: SiteId;
  title: string;
  zone: string;
  x: number;
  y: number;
  severity: IncidentSeverity;
  status: IncidentStatus;
  reportedAt: string;
  assignedGuardId: string;
  assignedGuardName: string;
  description: string;
  resolutionNote?: string;
  photoEvidence?: IncidentPhoto[];
}

export interface ActivityLogEntry {
  id: string;
  siteId: SiteId;
  timestamp: string;
  guardName: string;
  callsign: string;
  type:
    | 'CHECKPOINT'
    | 'CHECKIN'
    | 'INCIDENT'
    | 'DISPATCH'
    | 'ALERT'
    | 'PASSDOWN'
    | 'VISITOR'
    | 'ARMORY';
  message: string;
}

export interface ShiftAssignment {
  id: string;
  siteId: SiteId;
  shiftName: 'Morning' | 'Swing' | 'Night';
  window: string;
  post: string;
  guardId: string;
  guardName: string;
  callsign: string;
  status: ShiftStatus;
  startsAt?: string;
  endsAt?: string;
  assignmentId?: number;
  clockedInAt?: string;
  clockedOutAt?: string;
}

export type VisitorPurpose =
  | 'delivery'
  | 'contractor'
  | 'client_guest'
  | 'inspection'
  | 'maintenance'
  | 'other';

export type VisitorStatus = 'ON_SITE' | 'CHECKED_OUT' | 'DENIED_ENTRY';

export interface VisitorRecord {
  id: string;
  siteId: SiteId;
  visitorName: string;
  company: string;
  purpose: VisitorPurpose;
  vehiclePlate?: string;
  badgeNumber: string;
  hostPerson: string;
  receptionContactName?: string;
  receptionConfirmedAt?: string;
  checkedInAt: string;
  checkedOutAt?: string;
  status: VisitorStatus;
  notes?: string;
}

export interface PassDownLogRecord {
  id: string;
  siteId: SiteId;
  shiftWindow: string;
  shiftName: string;
  outgoingGuardName: string;
  outgoingGuardCallsign: string;
  incomingGuardName: string;
  incomingGuardCallsign: string;
  keysAccountedFor: boolean;
  radiosAccountedFor: boolean;
  equipmentNotes: string;
  patrolVehicleMileage?: number;
  standingOrders: string[];
  openHazards: string;
  acknowledged: boolean;
  loggedAt: string;
}

export interface CheckpointInspectionItem {
  id: string;
  label: string;
  passed: boolean;
  notes?: string;
}

export type WeaponCondition = 'PRISTINE' | 'GOOD' | 'CLEANING_REQUIRED' | 'MAINTENANCE_FLAGGED';

export type WeaponStatus = 'ISSUED' | 'IN_ARMORY' | 'INSPECTION';

export interface ArmoryWeaponRecord {
  id: string;
  siteId: SiteId;
  weaponType: string;
  serialNumber: string;
  assignedGuardId?: string;
  assignedGuardName?: string;
  ammunitionRounds: number;
  magazineCount: number;
  condition: WeaponCondition;
  issuedAt?: string;
  status: WeaponStatus;
  ballisticsVerified: boolean;
  notes?: string;
}

export interface ArmoryHandoverLog {
  id: string;
  siteId: SiteId;
  shiftName: string;
  shiftWindow: string;
  outgoingArmorer: string;
  incomingArmorer: string;
  weaponsAccountedTotal: number;
  ammunitionTotalRounds: number;
  ballisticsAuditPassed: boolean;
  loggedAt: string;
  notes: string;
}

export interface CheckpointScanSubmission {
  checkpointId: string;
  credential?: string;
  method?: 'NFC' | 'QR';
  guardId: string;
  guardName: string;
  guardCallsign: string;
  scannedAt: string;
  gpsVerified: boolean;
  distanceMeters?: number;
  checklist?: CheckpointInspectionItem[];
  notes?: string;
}


