import type { SiteRole } from '../types/organisation.ts';

/**
 * Least-privilege action matrix for the future site-scoped operational API.
 * This policy is not yet wired into operational routes; owner-only access remains
 * authoritative until every read/write route has been migrated and integration-tested.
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
  | 'shift_manage'
  | 'visitor_manage'
  | 'pass_down_acknowledge'
  | 'armory_manage'
  | 'maps_briefing_manage'
  | 'vehicle_gate'
  | 'vehicle_manage'
  | 'gatehouse_view';

const GUARD_ACTIONS: ReadonlySet<SiteOperationalAction> = new Set([
  'view_site_workspace',
  'checkpoint_scan',
  'incident_create',
  'visitor_check_in',
  'visitor_check_out',
  'pass_down_create',
  'activity_append',
  'vehicle_gate',
]);

const GATEHOUSE_ACTIONS: ReadonlySet<SiteOperationalAction> = new Set([
  'gatehouse_view',
  'visitor_check_in',
  'visitor_check_out',
  'vehicle_gate',
]);

const SUPERVISOR_ACTIONS: ReadonlySet<SiteOperationalAction> = new Set([
  ...GUARD_ACTIONS,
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
