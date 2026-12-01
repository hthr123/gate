/**
 * Organisation and access-control domain types for Watchpost.
 *
 * Shared application types for the organisation and access-control domain.
 * Database constraints and server-side checks remain authoritative.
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
export type SiteRole = 'site_supervisor' | 'guard' | 'gatehouse_operator';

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
