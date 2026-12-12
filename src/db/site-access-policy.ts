import type { SiteRole } from '../types/organisation.ts';

/**
 * Least-privilege action matrix for the future site-scoped operational API.
 * Assigned-site operational routes resolve this policy before reading or mutating
 * data. Unmigrated owner-only routes remain restricted to the owning account.
 */
export type SiteOperationalAction =
  | 'view_site_workspace'
  | 'checkpoint_scan'
  | 'incident_create'
  | 'visitor_check_in'
  | 'visitor_check_out'
  | 'pass_down_create'
  | 'activity_append'
  | 'guard_telemetry_write'
  | 'checkpoint_configure'
  | 'incident_resolve'
  | 'sensor_manage'
  | 'alert_manage'
  | 'shift_attendance'
  | 'shift_manage'
  | 'visitor_manage'
  | 'pass_down_acknowledge'
  | 'armory_manage'
  | 'maps_briefing_manage'
  | 'vehicle_lookup'
  | 'vehicle_entry'
  | 'vehicle_manage'
  | 'gatehouse_view'
  | 'presence_heartbeat'
  | 'presence_view';

const GUARD_ACTIONS: ReadonlySet<SiteOperationalAction> = new Set([
  'view_site_workspace',
  'checkpoint_scan',
  'incident_create',
  'pass_down_create',
  'activity_append',
  'shift_attendance',
  'presence_heartbeat',
]);

const GATEHOUSE_ACTIONS: ReadonlySet<SiteOperationalAction> = new Set([
  'gatehouse_view',
  'visitor_check_in',
  'visitor_check_out',
  'vehicle_lookup',
  'vehicle_entry',
  'presence_heartbeat',
]);

const SUPERVISOR_ACTIONS: ReadonlySet<SiteOperationalAction> = new Set([
  ...GUARD_ACTIONS,
  'visitor_check_in',
  'visitor_check_out',
  'vehicle_lookup',
  'vehicle_entry',
  'guard_telemetry_write',
  'checkpoint_configure',
  'incident_resolve',
  'sensor_manage',
  'alert_manage',
  'shift_manage',
  'visitor_manage',
  'pass_down_acknowledge',
  'armory_manage',
  'maps_briefing_manage',
  'vehicle_manage',
  'gatehouse_view',
  'presence_view',
]);

export function isSiteRole(value: unknown): value is SiteRole {
  return value === 'guard' || value === 'site_supervisor' || value === 'gatehouse_operator';
}

export function canPerformSiteAction(
  role: SiteRole,
  action: SiteOperationalAction
): boolean {
  if (role === 'guard') return GUARD_ACTIONS.has(action);
  if (role === 'site_supervisor') return SUPERVISOR_ACTIONS.has(action);
  if (role === 'gatehouse_operator') return GATEHOUSE_ACTIONS.has(action);
  return false;
}
