import { and, desc, eq, isNull, or } from 'drizzle-orm';
import { db } from './index.ts';
import { canPerformSiteAction, isSiteRole, type SiteOperationalAction } from './site-access-policy.ts';
import { clients, companies, siteAssignments, sites, users } from './schema.ts';
import type { SiteRole } from '../types/organisation.ts';

/** How long an assigned user can go without a heartbeat before they're flagged
 * as inactive on a supervisor's live view. Kept here, not hardcoded on the
 * client, so the threshold has one source of truth for both the read endpoint
 * and anything else that needs to reason about staleness. */
export const PRESENCE_INACTIVITY_THRESHOLD_MS = 20 * 60 * 1000;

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

/**
 * Records that an assigned guard/supervisor/gatehouse operator is actively
 * using their site portal right now. This is the only signal that catches an
 * operator who has simply stopped responding (fallen asleep, device locked,
 * walked off) during a quiet stretch with no visitors, vehicles or
 * checkpoints due - none of which would otherwise show up anywhere.
 */
export async function recordPresenceHeartbeat(
  actorUid: string,
  companyId: number,
  sitePk: number
): Promise<{ recordedAt: string }> {
  await resolveAssignedSiteContext(actorUid, companyId, sitePk, 'presence_heartbeat');
  const now = new Date();
  await db.update(siteAssignments)
    .set({ lastHeartbeatAt: now, updatedAt: now })
    .where(and(
      eq(siteAssignments.sitePk, sitePk),
      eq(siteAssignments.userUid, actorUid),
      eq(siteAssignments.status, 'active'),
    ));
  return { recordedAt: now.toISOString() };
}

export interface SitePresenceEntry {
  assignmentId: number;
  userUid: string;
  email: string;
  displayName: string | null;
  role: SiteRole;
  lastHeartbeatAt: string | null;
  isStale: boolean;
}

/**
 * Lists every actively-assigned guard/supervisor/gatehouse operator at a site
 * with their last heartbeat, for a supervisor's live view. `isStale` is
 * computed server-side against PRESENCE_INACTIVITY_THRESHOLD_MS so the
 * threshold can change in one place without the client needing to know it.
 */
export async function listSitePresence(
  actorUid: string,
  companyId: number,
  sitePk: number
): Promise<SitePresenceEntry[]> {
  await resolveAssignedSiteContext(actorUid, companyId, sitePk, 'presence_view');
  const rows = await db.select({
    assignmentId: siteAssignments.id,
    userUid: siteAssignments.userUid,
    email: users.email,
    displayName: users.displayName,
    role: siteAssignments.role,
    lastHeartbeatAt: siteAssignments.lastHeartbeatAt,
  })
    .from(siteAssignments)
    .innerJoin(users, eq(siteAssignments.userUid, users.uid))
    .where(and(
      eq(siteAssignments.sitePk, sitePk),
      eq(siteAssignments.status, 'active'),
    ))
    .orderBy(desc(siteAssignments.lastHeartbeatAt));

  const now = Date.now();
  return rows
    .filter((row): row is typeof row & { role: SiteRole } => isSiteRole(row.role))
    .map((row) => {
      const lastHeartbeatAt = row.lastHeartbeatAt ? row.lastHeartbeatAt.toISOString() : null;
      const ageMs = row.lastHeartbeatAt ? now - row.lastHeartbeatAt.getTime() : Number.POSITIVE_INFINITY;
      return {
        assignmentId: row.assignmentId,
        userUid: row.userUid,
        email: row.email,
        displayName: row.displayName,
        role: row.role,
        lastHeartbeatAt,
        isStale: ageMs > PRESENCE_INACTIVITY_THRESHOLD_MS,
      };
    });
}
