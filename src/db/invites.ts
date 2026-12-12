import { createHash, randomBytes } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser } from './users.ts';
import { requireCompanyAdmin, assignUserToCompany } from './organisations.ts';
import { canManageCompanyRole, isCompanyRole, type CompanyRole } from './company-membership-policy.ts';
import {
  companies,
  companyMemberInvites,
  companyMemberships,
  companyMembershipEvents,
  users,
} from './schema.ts';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const makeToken = () => randomBytes(32).toString('base64url');

/**
 * Invites someone by name + email to join a company with an operator role.
 * If they already have a verified Watchpost account under that email, they're
 * activated immediately instead of being sent an invite email.
 */
export async function createInvite(
  actorUid: string,
  companyId: number,
  email: string,
  displayName: string | null,
  role: CompanyRole
) {
  if (!Number.isSafeInteger(companyId) || companyId <= 0 || !email.trim() || !isCompanyRole(role)) {
    throw new Error('Invalid invite details.');
  }
  const normalizedEmail = email.trim().toLowerCase();

  return db.transaction(async (tx) => {
    const actor = await requireCompanyAdmin(tx, actorUid, companyId);
    if (!canManageCompanyRole(actor.role, role)) {
      throw new Error('You do not have permission to invite someone at this role.');
    }
    const [company] = await tx.select({ name: companies.name }).from(companies)
      .where(eq(companies.id, companyId)).limit(1);
    if (!company) throw new Error('Company not found.');

    const [existingUser] = await tx.select({ uid: users.uid })
      .from(users).where(sql`lower(${users.email}) = ${normalizedEmail}`).limit(1);
    if (existingUser) {
      const membership = await assignUserToCompany(actorUid, companyId, existingUser.uid, role);
      return { instant: true as const, companyName: company.name, membership };
    }

    const [actorUser] = await tx.select({ displayName: users.displayName, email: users.email })
      .from(users).where(eq(users.uid, actorUid)).limit(1);

    const token = makeToken();
    try {
      await tx.insert(companyMemberInvites).values({
        companyId,
        email: normalizedEmail,
        displayName: displayName?.trim() || null,
        role,
        tokenHash: hash(token),
        invitedByUid: actorUid,
      });
    } catch (error) {
      if (error instanceof Error && error.message.includes('company_member_invites_company_email_pending_idx')) {
        throw new Error('An invite is already pending for this email address.');
      }
      throw error;
    }

    return {
      instant: false as const,
      token,
      companyName: company.name,
      inviterName: actorUser?.displayName || actorUser?.email || 'A Watchpost administrator',
    };
  });
}

export async function listInvitesForCompany(actorUid: string, companyId: number) {
  if (!Number.isSafeInteger(companyId) || companyId <= 0) throw new Error('Invalid company ID.');
  await db.transaction(async (tx) => { await requireCompanyAdmin(tx, actorUid, companyId); });
  return db.select({
    id: companyMemberInvites.id,
    email: companyMemberInvites.email,
    displayName: companyMemberInvites.displayName,
    role: companyMemberInvites.role,
    status: companyMemberInvites.status,
    invitedAt: companyMemberInvites.invitedAt,
    acceptedAt: companyMemberInvites.acceptedAt,
  }).from(companyMemberInvites)
    .where(and(eq(companyMemberInvites.companyId, companyId), sql`${companyMemberInvites.status} != 'revoked'`))
    .orderBy(companyMemberInvites.invitedAt);
}

export async function revokeInvite(actorUid: string, companyId: number, inviteId: number) {
  if (!Number.isSafeInteger(companyId) || companyId <= 0 || !Number.isSafeInteger(inviteId) || inviteId <= 0) {
    throw new Error('Invalid invite details.');
  }
  return db.transaction(async (tx) => {
    await requireCompanyAdmin(tx, actorUid, companyId);
    const result = await tx.update(companyMemberInvites)
      .set({ status: 'revoked' })
      .where(and(
        eq(companyMemberInvites.id, inviteId),
        eq(companyMemberInvites.companyId, companyId),
        eq(companyMemberInvites.status, 'pending'),
      ))
      .returning({ id: companyMemberInvites.id });
    if (!result.length) throw new Error('Invite not found or already resolved.');
  });
}

export async function getInviteByToken(token: string) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [row] = await db.select({
    id: companyMemberInvites.id,
    companyId: companyMemberInvites.companyId,
    companyName: companies.name,
    email: companyMemberInvites.email,
    displayName: companyMemberInvites.displayName,
    role: companyMemberInvites.role,
  }).from(companyMemberInvites)
    .innerJoin(companies, eq(companies.id, companyMemberInvites.companyId))
    .where(and(eq(companyMemberInvites.tokenHash, hash(token)), eq(companyMemberInvites.status, 'pending')))
    .limit(1);
  return row ?? null;
}

/** Sets the invited person's password, grants their company membership, and signs them in. */
export async function acceptInvite(token: string, password: string) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 200) {
    throw new Error('Choose a password of at least 8 characters.');
  }
  const invite = await getInviteByToken(token);
  if (!invite) throw new Error('This invitation is invalid or has already been used.');

  let uid: string;
  try {
    const existing = await adminAuth.getUserByEmail(invite.email);
    await adminAuth.updateUser(existing.uid, {
      password,
      displayName: invite.displayName ?? existing.displayName,
    });
    uid = existing.uid;
  } catch {
    const created = await adminAuth.createUser({
      email: invite.email,
      password,
      displayName: invite.displayName ?? undefined,
    });
    uid = created.uid;
  }

  await getOrCreateUser(uid, invite.email, invite.displayName ?? null, null);

  await db.transaction(async (tx) => {
    const [membership] = await tx.insert(companyMemberships).values({
      companyId: invite.companyId, userUid: uid, role: invite.role, status: 'active', updatedAt: new Date(),
    }).onConflictDoUpdate({
      target: [companyMemberships.companyId, companyMemberships.userUid],
      set: { role: invite.role, status: 'active', updatedAt: new Date() },
    }).returning();
    await tx.insert(companyMembershipEvents).values({
      companyId: invite.companyId, membershipId: membership.id, action: 'assigned',
      targetUid: uid, role: invite.role,
    });
    await tx.update(companyMemberInvites).set({
      status: 'accepted', acceptedAt: new Date(), acceptedUid: uid,
    }).where(eq(companyMemberInvites.id, invite.id));
  });

  const customToken = await adminAuth.createCustomToken(uid);
  return { customToken, companyName: invite.companyName, role: invite.role };
}
