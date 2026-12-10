import { and, desc, eq, inArray, isNull, or } from 'drizzle-orm';
import { db } from './index.ts';
import { isSiteRole } from './site-access-policy.ts';
import { canManageCompanyRole, canRevokeCompanyMembership, type CompanyRole } from './company-membership-policy.ts';
import {
  clients,
  companies,
  companyMemberships,
  companyMembershipEvents,
  companyCurrencies,
  sites,
  siteAssignments,
  siteAssignmentEvents,
  users,
} from './schema.ts';

const COMPANY_ADMIN_ROLES = ['company_owner', 'system_admin', 'operations_manager'] as const;

export interface CreateCompanyInput {
  name: string;
  legalName?: string | null;
  registrationNumber?: string | null;
  defaultCurrency?: string;
  supportedCurrencies?: string[];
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
  const supportedCurrencies = [...new Set(
    (input.supportedCurrencies?.length ? input.supportedCurrencies : [currency])
      .map((code) => code.trim().toUpperCase())
  )];
  if (
    !userUid || !name || name.length > 160 ||
    !/^[A-Z]{3}$/.test(currency) ||
    supportedCurrencies.length === 0 ||
    supportedCurrencies.length > 20 ||
    supportedCurrencies.some((code) => !/^[A-Z]{3}$/.test(code)) ||
    !supportedCurrencies.includes(currency)
  ) {
    throw new Error('Invalid company details or currency configuration.');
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

    await tx.insert(companyCurrencies).values(supportedCurrencies.map((currencyCode) => ({
      companyId: company.id,
      currencyCode,
      isEnabled: true,
      isDefault: currencyCode === currency,
    })));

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

/**
 * Links one of the caller's existing sites to a client in their company.
 * A legacy site can only be claimed by its current owner; the client must belong
 * to the same company and the caller must have an active company-admin role.
 */
export async function assignOwnedSiteToClient(
  userUid: string,
  companyId: number,
  clientId: number,
  siteId: string
) {
  if (
    !userUid ||
    !Number.isSafeInteger(companyId) || companyId <= 0 ||
    !Number.isSafeInteger(clientId) || clientId <= 0 ||
    typeof siteId !== 'string' || !siteId.trim() || siteId.length > 160
  ) {
    throw new Error('Invalid site assignment details.');
  }

  return db.transaction(async (tx) => {
    const [membership] = await tx
      .select({ id: companyMemberships.id })
      .from(companyMemberships)
      .innerJoin(companies, eq(companyMemberships.companyId, companies.id))
      .where(and(
        eq(companyMemberships.companyId, companyId),
        eq(companyMemberships.userUid, userUid),
        eq(companyMemberships.status, 'active'),
        eq(companies.status, 'active'),
        inArray(companyMemberships.role, [...COMPANY_ADMIN_ROLES]),
      ))
      .limit(1);

    if (!membership) {
      throw new Error('You do not have permission to assign sites for this company.');
    }

    const [client] = await tx
      .select({ id: clients.id })
      .from(clients)
      .where(and(
        eq(clients.id, clientId),
        eq(clients.companyId, companyId),
        eq(clients.status, 'active'),
      ))
      .limit(1);

    if (!client) {
      throw new Error('Client not found in this company.');
    }

    const [site] = await tx
      .update(sites)
      .set({ companyId, clientId, updatedAt: new Date() })
      .where(and(
        eq(sites.ownerUid, userUid),
        eq(sites.siteId, siteId.trim()),
        or(isNull(sites.companyId), eq(sites.companyId, companyId)),
      ))
      .returning({ siteId: sites.siteId, companyId: sites.companyId, clientId: sites.clientId });

    if (!site) {
      throw new Error('Site not found or not owned by the requesting user.');
    }
    return site;
  });
}


/** Lists currencies only for users with an active membership in the company. */
export async function listCurrenciesForCompany(userUid: string, companyId: number) {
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
  if (!membership) throw new Error('You do not have access to this company.');

  return db.select({
    currencyCode: companyCurrencies.currencyCode,
    isEnabled: companyCurrencies.isEnabled,
    isDefault: companyCurrencies.isDefault,
  }).from(companyCurrencies).where(eq(companyCurrencies.companyId, companyId));
}

/** Replaces the enabled currency set; only company administrators may change it. */
export async function updateCompanyCurrencies(
  userUid: string,
  companyId: number,
  currencyCodes: string[],
  defaultCurrency: string,
) {
  const currencies = [...new Set(currencyCodes.map((code) => code.trim().toUpperCase()))];
  const defaultCode = defaultCurrency.trim().toUpperCase();
  if (
    !Number.isSafeInteger(companyId) || companyId <= 0 ||
    currencies.length === 0 || currencies.length > 20 ||
    currencies.some((code) => !/^[A-Z]{3}$/.test(code)) ||
    !/^[A-Z]{3}$/.test(defaultCode) || !currencies.includes(defaultCode)
  ) throw new Error('Invalid currency configuration.');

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
    if (!membership) throw new Error('You do not have permission to manage company currencies.');

    await tx.update(companyCurrencies)
      .set({ isEnabled: false, isDefault: false, updatedAt: new Date() })
      .where(eq(companyCurrencies.companyId, companyId));

    await tx.insert(companyCurrencies).values(currencies.map((currencyCode) => ({
      companyId,
      currencyCode,
      isEnabled: true,
      isDefault: currencyCode === defaultCode,
      updatedAt: new Date(),
    }))).onConflictDoUpdate({
      target: [companyCurrencies.companyId, companyCurrencies.currencyCode],
      set: {
        isEnabled: true,
        isDefault: false,
        updatedAt: new Date(),
      },
    });

    await tx.update(companies)
      .set({ defaultCurrency: defaultCode, updatedAt: new Date() })
      .where(eq(companies.id, companyId));

    await tx.update(companyCurrencies)
      .set({ isDefault: true, updatedAt: new Date() })
      .where(and(
        eq(companyCurrencies.companyId, companyId),
        eq(companyCurrencies.currencyCode, defaultCode),
      ));

    return tx.select({
      currencyCode: companyCurrencies.currencyCode,
      isEnabled: companyCurrencies.isEnabled,
      isDefault: companyCurrencies.isDefault,
    }).from(companyCurrencies).where(eq(companyCurrencies.companyId, companyId));
  });
}


/** Lists only sites attached to a company, with their current client assignment. */
export async function listSitesForCompany(userUid: string, companyId: number) {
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
  if (!membership) throw new Error('You do not have access to this company.');

  return db.select({
    sitePk: sites.pk,
    siteId: sites.siteId,
    name: sites.name,
    address: sites.address,
    clientId: sites.clientId,
    clientName: clients.name,
  }).from(sites)
    .leftJoin(clients, eq(sites.clientId, clients.id))
    .where(eq(sites.companyId, companyId));
}


/**
 * Lists site-level assignments for a company. This is administrative metadata only:
 * operational workspace access remains owner-scoped until every operational route
 * is migrated to the shared-site authorization model.
 */
export async function listSiteAssignmentsForCompany(userUid: string, companyId: number) {
  const [membership] = await db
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
  if (!membership) throw new Error('You do not have permission to manage site assignments.');

  return db.select({
    id: siteAssignments.id,
    sitePk: sites.pk,
    siteId: sites.siteId,
    siteName: sites.name,
    userUid: users.uid,
    email: users.email,
    displayName: users.displayName,
    role: siteAssignments.role,
    status: siteAssignments.status,
    assignedAt: siteAssignments.assignedAt,
    updatedAt: siteAssignments.updatedAt,
    assignedByUid: siteAssignments.assignedByUid,
    revokedByUid: siteAssignments.revokedByUid,
    revokedAt: siteAssignments.revokedAt,
  })
    .from(siteAssignments)
    .innerJoin(sites, eq(siteAssignments.sitePk, sites.pk))
    .innerJoin(users, eq(siteAssignments.userUid, users.uid))
    .where(eq(sites.companyId, companyId));
}

/** Returns append-only assignment lifecycle events to authorised company administrators. */
export async function listSiteAssignmentEventsForCompany(userUid: string, companyId: number) {
  const [membership] = await db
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
  if (!membership) throw new Error('You do not have permission to view site assignment history.');

  return db.select({
    id: siteAssignmentEvents.id,
    assignmentId: siteAssignmentEvents.assignmentId,
    siteId: sites.siteId,
    siteName: sites.name,
    action: siteAssignmentEvents.action,
    actorUid: siteAssignmentEvents.actorUid,
    targetUid: siteAssignmentEvents.targetUid,
    role: siteAssignmentEvents.role,
    occurredAt: siteAssignmentEvents.occurredAt,
  })
    .from(siteAssignmentEvents)
    .innerJoin(siteAssignments, eq(siteAssignmentEvents.assignmentId, siteAssignments.id))
    .innerJoin(sites, eq(siteAssignments.sitePk, sites.pk))
    .where(eq(sites.companyId, companyId))
    .orderBy(desc(siteAssignmentEvents.occurredAt))
    .limit(200);
}

/**
 * Creates or reactivates a site assignment for an existing, verified application user.
 * This does not yet grant operational data access; all /api/ops routes remain owner-scoped.
 */
export async function assignUserToCompanySite(
  actorUid: string,
  companyId: number,
  sitePk: number,
  targetUid: string,
  role: 'site_supervisor' | 'guard' | 'gatehouse_operator'
) {
  if (
    !Number.isSafeInteger(companyId) || companyId <= 0 ||
    !Number.isSafeInteger(sitePk) || sitePk <= 0 || !targetUid ||
    !isSiteRole(role)
  ) throw new Error('Invalid site assignment details.');

  return db.transaction(async (tx) => {
    const [membership] = await tx.select({ id: companyMemberships.id })
      .from(companyMemberships)
      .innerJoin(companies, eq(companyMemberships.companyId, companies.id))
      .where(and(
        eq(companyMemberships.companyId, companyId),
        eq(companyMemberships.userUid, actorUid),
        eq(companyMemberships.status, 'active'),
        eq(companies.status, 'active'),
        inArray(companyMemberships.role, [...COMPANY_ADMIN_ROLES]),
      )).limit(1);
    if (!membership) throw new Error('You do not have permission to manage site assignments.');

    const [site] = await tx.select({ pk: sites.pk })
      .from(sites)
      .where(and(
        eq(sites.companyId, companyId),
        eq(sites.pk, sitePk),
      )).limit(1);
    if (!site) throw new Error('Site not found in this company.');

    const [target] = await tx.select({ uid: users.uid })
      .from(users).where(eq(users.uid, targetUid)).limit(1);
    if (!target) throw new Error('The selected user does not have an application account.');

    const [assignment] = await tx.insert(siteAssignments).values({
      sitePk: site.pk,
      userUid: targetUid,
      assignedByUid: actorUid,
      revokedByUid: null,
      revokedAt: null,
      role,
      status: 'active',
      updatedAt: new Date(),
    }).onConflictDoUpdate({
      target: [siteAssignments.sitePk, siteAssignments.userUid],
      set: {
        role,
        status: 'active',
        assignedByUid: actorUid,
        revokedByUid: null,
        revokedAt: null,
        updatedAt: new Date(),
      },
    }).returning();
    await tx.insert(siteAssignmentEvents).values({
      assignmentId: assignment.id,
      action: 'assigned',
      actorUid,
      targetUid,
      role,
    });
    return assignment;
  });
}

/** Revokes an assignment without deleting its audit/history row. */
export async function revokeCompanySiteAssignment(
  actorUid: string,
  companyId: number,
  assignmentId: number
) {
  if (!Number.isSafeInteger(companyId) || companyId <= 0 ||
      !Number.isSafeInteger(assignmentId) || assignmentId <= 0) {
    throw new Error('Invalid site assignment details.');
  }
  const [membership] = await db.select({ id: companyMemberships.id })
    .from(companyMemberships)
    .innerJoin(companies, eq(companyMemberships.companyId, companies.id))
    .where(and(
      eq(companyMemberships.companyId, companyId),
      eq(companyMemberships.userUid, actorUid),
      eq(companyMemberships.status, 'active'),
      eq(companies.status, 'active'),
      inArray(companyMemberships.role, [...COMPANY_ADMIN_ROLES]),
    )).limit(1);
  if (!membership) throw new Error('You do not have permission to manage site assignments.');

  return db.transaction(async (tx) => {
    const [belongsToCompany] = await tx.select({
      id: siteAssignments.id,
      targetUid: siteAssignments.userUid,
      role: siteAssignments.role,
    })
      .from(siteAssignments)
      .innerJoin(sites, eq(siteAssignments.sitePk, sites.pk))
      .where(and(
        eq(siteAssignments.id, assignmentId),
        eq(sites.companyId, companyId),
        eq(siteAssignments.status, 'active'),
      )).limit(1);
    if (!belongsToCompany) throw new Error('Site assignment not found in this company.');

    const [revoked] = await tx.update(siteAssignments)
      .set({
        status: 'revoked',
        revokedByUid: actorUid,
        revokedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(
        eq(siteAssignments.id, assignmentId),
        eq(siteAssignments.status, 'active'),
      ))
      .returning({ id: siteAssignments.id });
    if (!revoked) throw new Error('Site assignment not found or already revoked.');
    await tx.insert(siteAssignmentEvents).values({
      assignmentId,
      action: 'revoked',
      actorUid,
      targetUid: belongsToCompany.targetUid,
      role: belongsToCompany.role as 'site_supervisor' | 'guard' | 'gatehouse_operator',
    });
    return revoked;
  });
}



export async function requireCompanyAdmin(tx: any, actorUid: string, companyId: number) {
  await tx.select({ id: companies.id }).from(companies).where(eq(companies.id, companyId)).for('update');
  const [membership] = await tx.select({ id: companyMemberships.id, role: companyMemberships.role })
    .from(companyMemberships)
    .innerJoin(companies, eq(companyMemberships.companyId, companies.id))
    .where(and(
      eq(companyMemberships.companyId, companyId),
      eq(companyMemberships.userUid, actorUid),
      eq(companyMemberships.status, 'active'),
      eq(companies.status, 'active'),
      inArray(companyMemberships.role, [...COMPANY_ADMIN_ROLES]),
    )).limit(1);
  if (!membership) throw new Error('You do not have permission to manage company memberships.');
  return membership;
}

/** Company administrators see membership metadata only; this does not grant site access. */
export async function listCompanyMembers(actorUid: string, companyId: number) {
  if (!Number.isSafeInteger(companyId) || companyId <= 0) throw new Error('Invalid company ID.');
  await db.transaction(async (tx) => { await requireCompanyAdmin(tx, actorUid, companyId); });
  return db.select({
    id: companyMemberships.id,
    userUid: users.uid,
    email: users.email,
    displayName: users.displayName,
    role: companyMemberships.role,
    status: companyMemberships.status,
    createdAt: companyMemberships.createdAt,
    updatedAt: companyMemberships.updatedAt,
  }).from(companyMemberships)
    .innerJoin(users, eq(companyMemberships.userUid, users.uid))
    .where(eq(companyMemberships.companyId, companyId))
    .orderBy(desc(companyMemberships.createdAt));
}


export async function assertCompanyRoleAssignmentAllowed(actorUid: string, companyId: number, targetRole: CompanyRole) {
  await db.transaction(async (tx) => {
    const actor = await requireCompanyAdmin(tx, actorUid, companyId);
    if (!canManageCompanyRole(actor.role, targetRole)) {
      throw new Error('You do not have permission to assign this company role.');
    }
  });
}

/** Assigns or reactivates an existing verified Watchpost account with role hierarchy enforcement. */
export async function assignUserToCompany(
  actorUid: string, companyId: number, targetUid: string, targetRole: CompanyRole
) {
  if (!Number.isSafeInteger(companyId) || companyId <= 0 || !targetUid || !targetRole) {
    throw new Error('Invalid company membership details.');
  }
  return db.transaction(async (tx) => {
    const actor = await requireCompanyAdmin(tx, actorUid, companyId);
    if (!canManageCompanyRole(actor.role, targetRole)) {
      throw new Error('You do not have permission to assign this company role.');
    }
    const [target] = await tx.select({ uid: users.uid }).from(users).where(eq(users.uid, targetUid)).limit(1);
    if (!target) throw new Error('Watchpost user not found.');
    const [existingMembership] = await tx.select({
      role: companyMemberships.role, status: companyMemberships.status,
    }).from(companyMemberships).where(and(
      eq(companyMemberships.companyId, companyId), eq(companyMemberships.userUid, targetUid),
    )).limit(1);
    if (existingMembership?.role === 'company_owner') {
      throw new Error('The company owner membership cannot be changed through team administration.');
    }
    if (existingMembership?.status === 'active' && !canManageCompanyRole(actor.role, existingMembership.role)) {
      throw new Error('You do not have permission to change this member\'s current role.');
    }
    const [membership] = await tx.insert(companyMemberships).values({
      companyId, userUid: targetUid, role: targetRole, status: 'active', updatedAt: new Date(),
    }).onConflictDoUpdate({
      target: [companyMemberships.companyId, companyMemberships.userUid],
      set: { role: targetRole, status: 'active', updatedAt: new Date() },
    }).returning();
    await tx.insert(companyMembershipEvents).values({
      companyId, membershipId: membership.id, action: 'assigned',
      actorUid, targetUid, role: targetRole,
    });
    return membership;
  });
}

/** Revokes membership without deleting its history; owner and self-revocation are prohibited. */
export async function revokeCompanyMembership(actorUid: string, companyId: number, membershipId: number) {
  if (!Number.isSafeInteger(companyId) || companyId <= 0 || !Number.isSafeInteger(membershipId) || membershipId <= 0) {
    throw new Error('Invalid company membership details.');
  }
  return db.transaction(async (tx) => {
    const actor = await requireCompanyAdmin(tx, actorUid, companyId);
    const [target] = await tx.select({
      id: companyMemberships.id, userUid: companyMemberships.userUid,
      role: companyMemberships.role, status: companyMemberships.status,
    }).from(companyMemberships).where(and(
      eq(companyMemberships.id, membershipId), eq(companyMemberships.companyId, companyId),
    )).limit(1);
    if (!target || target.status !== 'active') throw new Error('Company membership not found or already revoked.');
    if (!canManageCompanyRole(actor.role, target.role)) throw new Error('You do not have permission to revoke this member role.');
    let activeAdminCount = 0;
    if (COMPANY_ADMIN_ROLES.includes(target.role as typeof COMPANY_ADMIN_ROLES[number])) {
      const activeAdmins = await tx.select({ id: companyMemberships.id }).from(companyMemberships).where(and(
        eq(companyMemberships.companyId, companyId),
        eq(companyMemberships.status, 'active'),
        inArray(companyMemberships.role, [...COMPANY_ADMIN_ROLES]),
      ));
      activeAdminCount = activeAdmins.length;
    }
    if (!canRevokeCompanyMembership({ actorUid, targetUid: target.userUid, targetRole: target.role, activeAdminCount })) {
      throw new Error('This membership cannot be revoked: owner, self-removal and last-administrator safeguards apply.');
    }
    await tx.update(companyMemberships).set({ status: 'revoked', updatedAt: new Date() })
      .where(eq(companyMemberships.id, membershipId));
    await tx.insert(companyMembershipEvents).values({
      companyId, membershipId, action: 'revoked', actorUid,
      targetUid: target.userUid, role: target.role as CompanyRole,
    });
    return { id: membershipId };
  });
}

/** Append-only company membership audit history, visible only to company administrators. */
export async function listCompanyMembershipEvents(actorUid: string, companyId: number) {
  if (!Number.isSafeInteger(companyId) || companyId <= 0) throw new Error('Invalid company ID.');
  await db.transaction(async (tx) => { await requireCompanyAdmin(tx, actorUid, companyId); });
  return db.select({
    id: companyMembershipEvents.id, membershipId: companyMembershipEvents.membershipId,
    action: companyMembershipEvents.action, actorUid: companyMembershipEvents.actorUid,
    targetUid: companyMembershipEvents.targetUid, role: companyMembershipEvents.role,
    occurredAt: companyMembershipEvents.occurredAt,
  }).from(companyMembershipEvents)
    .where(eq(companyMembershipEvents.companyId, companyId))
    .orderBy(desc(companyMembershipEvents.occurredAt)).limit(200);
}
