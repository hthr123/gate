import { and, eq, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import {
  clients,
  companies,
  companyMemberships,
} from './schema.ts';

const COMPANY_ADMIN_ROLES = ['company_owner', 'system_admin', 'operations_manager'] as const;

export interface CreateCompanyInput {
  name: string;
  legalName?: string | null;
  registrationNumber?: string | null;
  defaultCurrency?: string;
}

export interface CreateClientInput {
  name: string;
  legalName?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
}

/**
 * Creates a company and its first owner membership atomically.
 * The Firebase UID must come from the verified server-side identity, never the request body.
 */
export async function createCompanyForUser(userUid: string, input: CreateCompanyInput) {
  const name = input.name.trim();
  const currency = (input.defaultCurrency || 'USD').trim().toUpperCase();
  if (!userUid || !name || name.length > 160 || !/^[A-Z]{3}$/.test(currency)) {
    throw new Error('Invalid company details.');
  }

  return db.transaction(async (tx) => {
    const [company] = await tx
      .insert(companies)
      .values({
        name,
        legalName: input.legalName?.trim() || null,
        registrationNumber: input.registrationNumber?.trim() || null,
        defaultCurrency: currency,
      })
      .returning();

    await tx.insert(companyMemberships).values({
      companyId: company.id,
      userUid,
      role: 'company_owner',
      status: 'active',
    });

    return company;
  });
}

export async function listCompaniesForUser(userUid: string) {
  return db
    .select({
      id: companies.id,
      name: companies.name,
      legalName: companies.legalName,
      registrationNumber: companies.registrationNumber,
      defaultCurrency: companies.defaultCurrency,
      status: companies.status,
      role: companyMemberships.role,
    })
    .from(companyMemberships)
    .innerJoin(companies, eq(companyMemberships.companyId, companies.id))
    .where(and(
      eq(companyMemberships.userUid, userUid),
      eq(companyMemberships.status, 'active'),
      eq(companies.status, 'active'),
    ));
}

/** Creates a client only for an active company membership with an administrative role. */
export async function createClientForCompany(
  userUid: string,
  companyId: number,
  input: CreateClientInput
) {
  const name = input.name.trim();
  if (!Number.isSafeInteger(companyId) || companyId <= 0 || !name || name.length > 160) {
    throw new Error('Invalid client details.');
  }

  return db.transaction(async (tx) => {
    const [membership] = await tx
      .select({ id: companyMemberships.id })
      .from(companyMemberships)
      .innerJoin(companies, eq(companyMemberships.companyId, companies.id))
      .where(and(
        eq(companies.status, 'active'),
        eq(companyMemberships.companyId, companyId),
        eq(companyMemberships.userUid, userUid),
        eq(companyMemberships.status, 'active'),
        inArray(companyMemberships.role, [...COMPANY_ADMIN_ROLES]),
      ))
      .limit(1);

    if (!membership) {
      throw new Error('You do not have permission to manage clients for this company.');
    }

    const [client] = await tx
      .insert(clients)
      .values({
        companyId,
        name,
        legalName: input.legalName?.trim() || null,
        contactEmail: input.contactEmail?.trim() || null,
        contactPhone: input.contactPhone?.trim() || null,
      })
      .returning();

    return client;
  });
}

export async function listClientsForCompany(userUid: string, companyId: number) {
  const [membership] = await db
    .select({ id: companyMemberships.id })
    .from(companyMemberships)
    .innerJoin(companies, eq(companyMemberships.companyId, companies.id))
    .where(and(
      eq(companies.status, 'active'),
      eq(companyMemberships.companyId, companyId),
      eq(companyMemberships.userUid, userUid),
      eq(companyMemberships.status, 'active'),
    ))
    .limit(1);

  if (!membership) {
    throw new Error('You do not have access to this company.');
  }

  return db
    .select()
    .from(clients)
    .where(and(
      eq(clients.companyId, companyId),
      eq(clients.status, 'active'),
    ));
}
