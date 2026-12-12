import { createHash, randomBytes } from 'node:crypto';
import { and, eq, isNull, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  activityLogs, checkpointReaders, checkpoints, clients, companies,
  guardCardCredentials, siteAssignments, sites, users,
} from './schema.ts';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const token = () => randomBytes(32).toString('base64url');
const validToken = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);

export async function listCardEligibleGuards(sitePk: number) {
  return db.select({ uid: users.uid, name: users.displayName })
    .from(siteAssignments).innerJoin(users, eq(users.uid, siteAssignments.userUid))
    .where(and(eq(siteAssignments.sitePk, sitePk), eq(siteAssignments.role, 'guard'),
      eq(siteAssignments.status, 'active')))
    .orderBy(users.displayName, users.uid);
}

export async function issueGuardCard(sitePk: number, guardUid: string): Promise<string | null> {
  const secret = token();
  return db.transaction(async tx => {
    const [assignment] = await tx.select({ id: siteAssignments.id, version: sql<string>`${siteAssignments.updatedAt}::text` }).from(siteAssignments)
      .where(and(eq(siteAssignments.sitePk, sitePk), eq(siteAssignments.userUid, guardUid),
        eq(siteAssignments.role, 'guard'), eq(siteAssignments.status, 'active')))
      .limit(1).for('update');
    if (!assignment) return null;
    await tx.insert(guardCardCredentials).values({ assignmentId: assignment.id, assignmentVersion: assignment.version, tokenHash: hash(secret) })
      .onConflictDoUpdate({ target: guardCardCredentials.assignmentId, set: { tokenHash: hash(secret), assignmentVersion: assignment.version } });
    return secret;
  });
}

export async function issueCheckpointReader(
  sitePk: number, ownerUid: string, siteId: string, checkpointId: string
): Promise<string | null> {
  const [checkpoint] = await db.select({ pk: checkpoints.pk }).from(checkpoints)
    .where(and(eq(checkpoints.ownerUid, ownerUid), eq(checkpoints.siteId, siteId),
      eq(checkpoints.checkpointId, checkpointId))).limit(1);
  if (!checkpoint) return null;
  const secret = token();
  await db.insert(checkpointReaders).values({ sitePk, checkpointPk: checkpoint.pk, tokenHash: hash(secret) })
    .onConflictDoUpdate({
      target: [checkpointReaders.sitePk, checkpointReaders.checkpointPk],
      set: { tokenHash: hash(secret) },
    });
  return secret;
}

export async function recordReaderTap(readerKey: unknown, cardKey: unknown, eventId: unknown, capturedAt?: unknown) {
  if (!validToken(readerKey) || !validToken(cardKey) || typeof eventId !== 'string' ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(eventId)) {
    return { result: 'invalid' } as const;
  }
  let capturedTime: number | undefined;
  if (capturedAt !== undefined) {
    if (typeof capturedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(capturedAt)) {
      return { result: 'invalid' } as const;
    }
    capturedTime = Date.parse(capturedAt);
    if (!Number.isFinite(capturedTime) || new Date(capturedTime).toISOString() !== capturedAt) {
      return { result: 'invalid' } as const;
    }
  }
  return db.transaction(async tx => {
    const [reader] = await tx.select({
      id: checkpointReaders.id, pk: checkpoints.pk, checkpointId: checkpoints.checkpointId,
      sitePk: sites.pk, ownerUid: sites.ownerUid, siteId: sites.siteId,
    }).from(checkpointReaders)
      .innerJoin(sites, eq(sites.pk, checkpointReaders.sitePk))
      .innerJoin(companies, eq(companies.id, sites.companyId))
      .leftJoin(clients, eq(clients.id, sites.clientId))
      .innerJoin(checkpoints, and(eq(checkpoints.pk, checkpointReaders.checkpointPk),
        eq(checkpoints.ownerUid, sites.ownerUid), eq(checkpoints.siteId, sites.siteId)))
      .where(and(eq(checkpointReaders.tokenHash, hash(readerKey)), eq(companies.status, 'active'),
        or(isNull(sites.clientId), eq(clients.status, 'active'))))
      .limit(1).for('update', { of: checkpointReaders });
    if (!reader) return { result: 'denied' } as const;

    const [assignment] = await tx.select({ userUid: siteAssignments.userUid })
      .from(siteAssignments).innerJoin(guardCardCredentials, eq(guardCardCredentials.assignmentId, siteAssignments.id))
      .where(and(eq(siteAssignments.sitePk, reader.sitePk), eq(siteAssignments.role, 'guard'),
        eq(siteAssignments.status, 'active'), eq(guardCardCredentials.tokenHash, hash(cardKey)),
        sql`${guardCardCredentials.assignmentVersion} = ${siteAssignments.updatedAt}::text`))
      .limit(1).for('update', { of: siteAssignments });
    if (!assignment) return { result: 'denied' } as const;

    const receivedAt = new Date();
    const logId = 'reader-tap:' + reader.id + ':' + eventId.toLowerCase();
    const [existing] = await tx.select({ actorUid: activityLogs.actorUid, timestamp: activityLogs.timestamp })
      .from(activityLogs).where(and(eq(activityLogs.ownerUid, reader.ownerUid), eq(activityLogs.logId, logId))).limit(1);
    if (existing) {
      if (existing.actorUid !== assignment.userUid) return { result: 'conflict' } as const;
      return { result: 'recorded', scannedAt: existing.timestamp } as const;
    }

    const now = receivedAt.getTime();
    if (capturedTime !== undefined && (capturedTime < now - 86_400_000 || capturedTime > now + 60_000)) {
      return { result: 'invalid' } as const;
    }
    const scannedAt = new Date(Math.min(capturedTime ?? now, now));
    await tx.insert(activityLogs).values({
      ownerUid: reader.ownerUid, actorUid: assignment.userUid, logId, siteId: reader.siteId,
      timestamp: scannedAt.toISOString(), verifiedCheckpointId: reader.checkpointId,
      guardName: assignment.userUid,
      callsign: assignment.userUid.slice(0, 12), type: 'CHECKPOINT',
      message: 'Checkpoint ' + reader.checkpointId + ' scanned via NFC card reader.' +
        (capturedTime === undefined ? '' : ' Reader-reported scan time. Received ' + receivedAt.toISOString() + '.'),
    });
    await tx.update(checkpoints).set({
      lastScannedSecAgo: Math.floor((now - scannedAt.getTime()) / 1000),
      lastVerifiedScanAt: scannedAt, status: 'VERIFIED',
      lastGuardName: assignment.userUid, updatedAt: receivedAt,
    }).where(and(eq(checkpoints.pk, reader.pk),
      or(isNull(checkpoints.lastVerifiedScanAt),
        sql`${checkpoints.lastVerifiedScanAt} <= ${scannedAt.toISOString()}::timestamptz`)));
    return { result: 'recorded', scannedAt: scannedAt.toISOString() } as const;
  });
}
