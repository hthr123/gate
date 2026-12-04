import { and, gte, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null,
  verifiedGoogleSignInAt: Date | null = null
) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName ?? null,
        verifiedGoogleSignInAt,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName: displayName ?? null,
          verifiedGoogleSignInAt,
          updatedAt: new Date(),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Failed to synchronize user account.', { cause: error });
  }
}

/** Only resolve a unique, recently verified Google sign-in to this workspace. */
export async function findRecentPilotGuardAccount(email: string, now = new Date()) {
  const rows = await db.select({ uid: users.uid }).from(users).where(and(
    sql`lower(${users.email}) = ${email}`,
    gte(users.verifiedGoogleSignInAt, new Date(now.getTime() - 15 * 60_000)),
    sql`${users.verifiedGoogleSignInAt} <= ${now.toISOString()}::timestamptz`,
  )).limit(2);
  return rows.length === 1 ? rows[0].uid : null;
}
