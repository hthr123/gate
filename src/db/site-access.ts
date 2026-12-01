import { and, eq, isNull, or } from 'drizzle-orm';
import { db } from './index.ts';
import { canPerformSiteAction, isSiteRole, type SiteOperationalAction } from './site-access-policy.ts';
import { clients, companies, siteAssignments, sites } from './schema.ts';
import type { SiteRole } from '../types/organisation.ts';

export interface AssignedSiteContext {
  sitePk: number;
  siteId: string;
  ownerUid: string;
  companyId: number;
  clientId: number | null;
  role: SiteRole;
}

/**
 * Resolves an authenticated user's active assignment to one exact site and
 * checks the requested action against the least-privilege role matrix.
 *
 * The resolver currently protects the assigned-site workspace read endpoint.
 * Additional operational read/write routes must use it before those capabilities
 * are enabled for assigned users.
 */
export async function resolveAssignedSiteContext(
  actorUid: string,
  companyId: number,
  sitePk: number,
  action: SiteOperationalAction
): Promise<AssignedSiteContext> {
  if (
    !actorUid ||
    !Number.isSafeInteger(companyId) || companyId <= 0 ||
    !Number.isSafeInteger(sitePk) || sitePk <= 0
  ) {
    throw new Error('A valid user, company and site are required.');
  }

  const [row] = await db.select({
    sitePk: sites.pk,
    siteId: sites.siteId,
    ownerUid: sites.ownerUid,
    companyId: sites.companyId,
    clientId: sites.clientId,
    role: siteAssignments.role,
  })
    .from(siteAssignments)
    .innerJoin(sites, eq(siteAssignments.sitePk, sites.pk))
    .innerJoin(companies, eq(sites.companyId, companies.id))
    .leftJoin(clients, eq(sites.clientId, clients.id))
    .where(and(
      eq(siteAssignments.userUid, actorUid),
      eq(siteAssignments.status, 'active'),
      eq(sites.pk, sitePk),
      eq(sites.companyId, companyId),
      eq(companies.status, 'active'),
      or(isNull(sites.clientId), eq(clients.status, 'active')),
    ))
    .limit(1);

  if (!row || !isSiteRole(row.role)) {
    throw new Error('Active site assignment not found or access denied.');
  }
  if (!canPerformSiteAction(row.role, action)) {
    throw new Error('Your site role does not permit this operation.');
  }

  return {
    sitePk: row.sitePk,
    siteId: row.siteId,
    ownerUid: row.ownerUid,
    companyId: row.companyId!,
    clientId: row.clientId,
    role: row.role,
  };
}

/**
 * Lists only the assigned site directory for a user. This exposes site identity
 * metadata, not guards, incidents, patrols, visitors, armory or other operations.
 */
export async function listAssignedSitesForUser(actorUid: string) {
  if (!actorUid) throw new Error('A valid authenticated user is required.');

  const rows = await db.select({
    sitePk: sites.pk,
    siteId: sites.siteId,
    name: sites.name,
    address: sites.address,
    timezoneLabel: sites.timezoneLabel,
    companyId: companies.id,
    companyName: companies.name,
    clientId: clients.id,
    clientName: clients.name,
    role: siteAssignments.role,
  })
    .from(siteAssignments)
    .innerJoin(sites, eq(siteAssignments.sitePk, sites.pk))
    .innerJoin(companies, eq(sites.companyId, companies.id))
    .leftJoin(clients, eq(sites.clientId, clients.id))
    .where(and(
      eq(siteAssignments.userUid, actorUid),
      eq(siteAssignments.status, 'active'),
      eq(companies.status, 'active'),
      or(isNull(sites.clientId), eq(clients.status, 'active')),
    ))
    .orderBy(sites.name);

  return rows.filter((row) =>
    isSiteRole(row.role) && (canPerformSiteAction(row.role, 'view_site_workspace') || canPerformSiteAction(row.role, 'gatehouse_view'))
  );
}
