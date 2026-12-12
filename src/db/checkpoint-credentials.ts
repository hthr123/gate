import { createHash, randomBytes } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { db } from './index.ts';
import { checkpointCredentials, checkpoints } from './schema.ts';

const hashToken = (token: string) => createHash('sha256').update(token, 'utf8').digest('hex');

export async function rotateCheckpointCredential(
  ownerUid: string,
  actorUid: string,
  siteId: string,
  checkpointId: string
): Promise<{ credential: string; createdAt: Date }> {
  if (!ownerUid || !actorUid || !siteId || !checkpointId || checkpointId.length > 160) {
    throw new Error('Invalid checkpoint credential request.');
  }
  const credential = randomBytes(32).toString('base64url');
  const createdAt = new Date();
  await db.transaction(async (tx) => {
    const [checkpoint] = await tx.select({ id: checkpoints.pk })
      .from(checkpoints)
      .where(and(
        eq(checkpoints.ownerUid, ownerUid),
        eq(checkpoints.siteId, siteId),
        eq(checkpoints.checkpointId, checkpointId),
      )).limit(1).for('update');
    if (!checkpoint) throw new Error('Checkpoint not found at this assigned site.');

    await tx.update(checkpointCredentials)
      .set({ revokedAt: createdAt })
      .where(and(
        eq(checkpointCredentials.ownerUid, ownerUid),
        eq(checkpointCredentials.siteId, siteId),
        eq(checkpointCredentials.checkpointId, checkpointId),
        isNull(checkpointCredentials.revokedAt),
      ));
    await tx.insert(checkpointCredentials).values({
      ownerUid, siteId, checkpointId, tokenHash: hashToken(credential),
      createdByUid: actorUid, createdAt,
    });
  });
  return { credential, createdAt };
}

export async function verifyCheckpointCredential(
  ownerUid: string,
  siteId: string,
  checkpointId: string,
  credential: string
): Promise<boolean> {
  if (!ownerUid || !siteId || !checkpointId || typeof credential !== 'string' ||
      credential.length < 32 || credential.length > 128) return false;
  const [record] = await db.select({ id: checkpointCredentials.id })
    .from(checkpointCredentials)
    .where(and(
      eq(checkpointCredentials.ownerUid, ownerUid),
      eq(checkpointCredentials.siteId, siteId),
      eq(checkpointCredentials.checkpointId, checkpointId),
      eq(checkpointCredentials.tokenHash, hashToken(credential)),
      isNull(checkpointCredentials.revokedAt),
    )).limit(1);
  return Boolean(record);
}
