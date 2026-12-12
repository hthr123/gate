export const COMPANY_ROLES = [
  'company_owner',
  'system_admin',
  'operations_manager',
  'area_manager',
  'hr_officer',
  'finance_officer',
  /** Monitoring-only role: sees the company-wide Control Room (live
   * presence/performance across every site) and nothing else - no
   * Organisation/admin pages, no site or team management. */
  'dispatcher',
] as const;

export type CompanyRole = typeof COMPANY_ROLES[number];

export function isCompanyRole(value: unknown): value is CompanyRole {
  return typeof value === 'string' && (COMPANY_ROLES as readonly string[]).includes(value);
}

export function canManageCompanyRole(actorRole: unknown, targetRole: unknown): boolean {
  if (!isCompanyRole(actorRole) || !isCompanyRole(targetRole) || targetRole === 'company_owner') return false;
  if (actorRole === 'company_owner') return true;
  if (actorRole === 'system_admin') return ['operations_manager', 'area_manager', 'hr_officer', 'finance_officer', 'dispatcher'].includes(targetRole);
  if (actorRole === 'operations_manager') return ['area_manager', 'hr_officer', 'finance_officer', 'dispatcher'].includes(targetRole);
  return false;
}

export function canRevokeCompanyMembership(input: {
  actorUid: string;
  targetUid: string;
  targetRole: unknown;
  activeAdminCount: number;
}): boolean {
  if (!input.actorUid || !input.targetUid || input.actorUid === input.targetUid) return false;
  if (!isCompanyRole(input.targetRole) || input.targetRole === 'company_owner') return false;
  if (['company_owner', 'system_admin', 'operations_manager'].includes(input.targetRole) && input.activeAdminCount <= 1) return false;
  return true;
}
