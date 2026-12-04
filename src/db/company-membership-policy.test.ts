import assert from 'node:assert/strict';
import test from 'node:test';
import { canManageCompanyRole, canRevokeCompanyMembership } from './company-membership-policy.ts';

test('company role assignment follows administrator hierarchy', () => {
  assert.equal(canManageCompanyRole('company_owner', 'system_admin'), true);
  assert.equal(canManageCompanyRole('system_admin', 'system_admin'), false);
  assert.equal(canManageCompanyRole('operations_manager', 'area_manager'), true);
  assert.equal(canManageCompanyRole('operations_manager', 'hr_officer'), true);
  assert.equal(canManageCompanyRole('area_manager', 'finance_officer'), false);
  assert.equal(canManageCompanyRole('company_owner', 'company_owner'), false);
});

test('owner, self and last administrator memberships cannot be revoked', () => {
  assert.equal(canRevokeCompanyMembership({ actorUid:'a', targetUid:'b', targetRole:'company_owner', activeAdminCount:3 }), false);
  assert.equal(canRevokeCompanyMembership({ actorUid:'a', targetUid:'a', targetRole:'hr_officer', activeAdminCount:3 }), false);
  assert.equal(canRevokeCompanyMembership({ actorUid:'a', targetUid:'b', targetRole:'system_admin', activeAdminCount:1 }), false);
  assert.equal(canRevokeCompanyMembership({ actorUid:'a', targetUid:'b', targetRole:'hr_officer', activeAdminCount:1 }), true);
});
