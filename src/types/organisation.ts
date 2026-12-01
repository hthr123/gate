/**
 * Organisation and access-control domain types for Watchpost.
 *
 * These are application types only. Database tables, migrations and
 * server-side authorization are introduced in subsequent Phase 1 steps.
 */

export type CompanyId = number;
export type ClientId = number;
export type MembershipId = number;

export type CompanyStatus = 'active' | 'suspended' | 'archived';
export type ClientStatus = 'active' | 'suspended' | 'archived';
export type MembershipStatus = 'pending' | 'active' | 'suspended' | 'revoked';

export type CompanyRole =
  | 'company_owner'
  | 'system_admin'
  | 'operations_manager'
  | 'area_manager'
  | 'hr_officer'
  | 'finance_officer';

export type ClientRole = 'client_admin' | 'client_viewer';
export type SiteRole = 'site_supervisor' | 'guard';

export interface Company {
  id: CompanyId;
  name: string;
  legalName?: string;
  registrationNumber?: string;
  defaultCurrency: string;
  status: CompanyStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Client {
  id: ClientId;
  companyId: CompanyId;
  name: string;
  legalName?: string;
  contactEmail?: string;
  contactPhone?: string;
  status: ClientStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CompanyMembership {
  id: MembershipId;
  companyId: CompanyId;
  userUid: string;
  role: CompanyRole;
  status: MembershipStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ClientMembership {
  id: MembershipId;
  clientId: ClientId;
  userUid: string;
  role: ClientRole;
  status: MembershipStatus;
  createdAt: string;
  updatedAt: string;
}

export interface SiteAssignment {
  id: MembershipId;
  siteId: string;
  userUid: string;
  role: SiteRole;
  status: MembershipStatus;
  assignedAt: string;
  updatedAt: string;
}
