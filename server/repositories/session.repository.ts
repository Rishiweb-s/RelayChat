import { and, eq, isNull } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { userSessions } from '../../src/db/schema.ts';
import { logger } from '../config/logger.ts';
import { getPgErrorCode } from '../utils/cursor.ts';

const handleRepoError = (event: string, error: unknown): never => {
  logger.error(event, {
    errorName: error instanceof Error ? error.name : 'UnknownError',
    pgCode: getPgErrorCode(error),
  });
  throw new Error('Database operation failed. Please try again later.', { cause: error });
};

export async function createOrTouchSession(params: {
  userId: string;
  sessionTokenHash: string;
  deviceLabel: string;
  expiresAt: Date;
}) {
  try {
    const [row] = await db
      .insert(userSessions)
      .values({
        userId: params.userId,
        sessionTokenHash: params.sessionTokenHash,
        deviceLabel: params.deviceLabel.slice(0, 120),
        expiresAt: params.expiresAt,
      })
      .onConflictDoUpdate({
        target: userSessions.sessionTokenHash,
        set: {
          lastActiveAt: new Date(),
        },
      })
      .returning({
        id: userSessions.id,
        userId: userSessions.userId,
        lastActiveAt: userSessions.lastActiveAt,
        expiresAt: userSessions.expiresAt,
      });

    return row;
  } catch (error) {
    return handleRepoError('repo_upsert_session_failed', error);
  }
}

export async function revokeAllUserSessions(userId: string): Promise<number> {
  try {
    const rows = await db
      .update(userSessions)
      .set({ revokedAt: new Date(), socketId: null })
      .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)))
      .returning({ id: userSessions.id });
    return rows.length;
  } catch (error) {
    return handleRepoError('repo_revoke_all_sessions_failed', error);
  }
}
