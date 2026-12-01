import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { canPerformSiteAction, isSiteRole, type SiteOperationalAction } from './site-access-policy.ts';

const allActions: SiteOperationalAction[] = [
  'view_site_workspace',
  'checkpoint_scan',
  'incident_create',
  'visitor_check_in',
  'visitor_check_out',
  'pass_down_create',
  'activity_append',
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
  'vehicle_lookup',
  'vehicle_entry',
  'vehicle_manage',
  'gatehouse_view',
];

test('site role validator accepts only supported site roles', () => {
  assert.equal(isSiteRole('guard'), true);
  assert.equal(isSiteRole('site_supervisor'), true);
  assert.equal(isSiteRole('gatehouse_operator'), true);
  assert.equal(isSiteRole('company_owner'), false);
  assert.equal(isSiteRole('client_admin'), false);
  assert.equal(isSiteRole(null), false);
});

test('guards receive only field-operational actions', () => {
  const allowed = new Set<SiteOperationalAction>([
    'view_site_workspace',
    'checkpoint_scan',
    'incident_create',
    'pass_down_create',
    'activity_append',
  ]);
  for (const action of allActions) {
    assert.equal(canPerformSiteAction('guard', action), allowed.has(action), action);
  }
});

test('gatehouse operators receive only gatehouse visitor and vehicle-entry actions', () => {
  const allowed = new Set<SiteOperationalAction>(['gatehouse_view', 'visitor_check_in', 'visitor_check_out', 'vehicle_lookup', 'vehicle_entry']);
  for (const action of allActions) {
    assert.equal(canPerformSiteAction('gatehouse_operator', action), allowed.has(action), action);
  }
});

test('site supervisors receive field and gatehouse actions plus site operational management', () => {
  for (const action of allActions) {
    assert.equal(canPerformSiteAction('site_supervisor', action), true, action);
  }
});

test('guard telemetry management is supervisor-only', () => {
  assert.equal(canPerformSiteAction('guard', 'guard_telemetry_write'), false);
  assert.equal(canPerformSiteAction('site_supervisor', 'guard_telemetry_write'), true);
});

test('incident resolution is supervisor-only', () => {
  assert.equal(canPerformSiteAction('guard', 'incident_resolve'), false);
  assert.equal(canPerformSiteAction('site_supervisor', 'incident_resolve'), true);
});

test('sensor management is supervisor-only', () => {
  assert.equal(canPerformSiteAction('guard', 'sensor_manage'), false);
  assert.equal(canPerformSiteAction('site_supervisor', 'sensor_manage'), true);
});

test('alert management is supervisor-only', () => {
  assert.equal(canPerformSiteAction('guard', 'alert_manage'), false);
  assert.equal(canPerformSiteAction('site_supervisor', 'alert_manage'), true);
});

test('only gatehouse operators and supervisors can operate the vehicle gate', () => {
  assert.equal(canPerformSiteAction('guard', 'vehicle_lookup'), false);
  assert.equal(canPerformSiteAction('guard', 'vehicle_entry'), false);
  assert.equal(canPerformSiteAction('gatehouse_operator', 'vehicle_lookup'), true);
  assert.equal(canPerformSiteAction('gatehouse_operator', 'vehicle_entry'), true);
  assert.equal(canPerformSiteAction('gatehouse_operator', 'vehicle_manage'), false);
  assert.equal(canPerformSiteAction('site_supervisor', 'vehicle_lookup'), true);
  assert.equal(canPerformSiteAction('site_supervisor', 'vehicle_entry'), true);
  assert.equal(canPerformSiteAction('site_supervisor', 'vehicle_manage'), true);
});
test('patrol guards cannot access gatehouse visitor records', () => {
  assert.equal(canPerformSiteAction('guard', 'visitor_check_in'), false);
  assert.equal(canPerformSiteAction('guard', 'visitor_check_out'), false);
  assert.equal(canPerformSiteAction('gatehouse_operator', 'visitor_check_in'), true);
  assert.equal(canPerformSiteAction('gatehouse_operator', 'visitor_check_out'), true);
});
