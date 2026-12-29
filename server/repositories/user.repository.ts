import { and, asc, eq, ilike, isNull, ne, or } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { userSessions, users } from '../../src/db/schema.ts';
import { logger } from '../config/logger.ts';
import { escapeLikePattern, getPgErrorCode } from '../utils/cursor.ts';
import { AppError } from '../utils/AppError.ts';

const handleRepoError = (event: string, error: unknown): never => {
  if (error instanceof AppError) throw error;
  logger.error(event, {
    errorName: error instanceof Error ? error.name : 'UnknownError',
    pgCode: getPgErrorCode(error),
  });
  throw new Error('Database operation failed. Please try again later.', { cause: error });
};

const publicUserColumns = {
  id: users.id,
  username: users.username,
  displayName: users.displayName,
  bio: users.bio,
  avatarUrl: users.avatarUrl,
  lastSeen: users.lastSeen,
};

export async function findOwnUserById(userId: string) {
  try {
    const [row] = await db
      .select({
        id: users.id,
        uid: users.uid,
        username: users.username,
        email: users.email,
        displayName: users.displayName,
        bio: users.bio,
        avatarUrl: users.avatarUrl,
        browserNotifications: users.browserNotifications,
        showMessagePreview: users.showMessagePreview,
        soundEnabled: users.soundEnabled,
        lastSeen: users.lastSeen,
        deletedAt: users.deletedAt,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    return row ?? null;
  } catch (error) {
    return handleRepoError('repo_find_own_user_failed', error);
  }
}

export async function findPublicUserById(userId: string) {
  try {
    const [row] = await db
      .select(publicUserColumns)
      .from(users)
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      .limit(1);
    return row ?? null;
  } catch (error) {
    return handleRepoError('repo_find_public_user_failed', error);
  }
}

export async function searchPublicUsers(params: {
  excludeUserId: string;
  query: string;
  limit: number;
}) {
  try {
    const trimmed = params.query.trim();
    const baseCondition = and(ne(users.id, params.excludeUserId), isNull(users.deletedAt));

    const whereClause =
      trimmed.length > 0
        ? and(
            baseCondition,
            or(
              ilike(users.usernameLower, `%${escapeLikePattern(trimmed.toLowerCase())}%`),
              ilike(users.displayName, `%${escapeLikePattern(trimmed)}%`),
            ),
          )
        : baseCondition;

    return await db
      .select(publicUserColumns)
      .from(users)
      .where(whereClause)
      .orderBy(asc(users.displayName), asc(users.id))
      .limit(params.limit);
  } catch (error) {
    return handleRepoError('repo_search_users_failed', error);
  }
}

export interface ProfileUpdatePayload {
  displayName?: string;
  username?: string;
  bio?: string;
  avatarUrl?: string | null;
  browserNotifications?: boolean;
  showMessagePreview?: boolean;
  soundEnabled?: boolean;
}

export async function updateUserProfile(userId: string, data: ProfileUpdatePayload) {
  try {
    const patch: Record<string, unknown> = {
      updatedAt: new Date(),
    };

    if (data.displayName !== undefined) patch.displayName = data.displayName;
    if (data.username !== undefined) {
      patch.username = data.username;
      patch.usernameLower = data.username.toLowerCase();
    }
    if (data.bio !== undefined) patch.bio = data.bio;
    if (data.avatarUrl !== undefined) patch.avatarUrl = data.avatarUrl;
    if (data.browserNotifications !== undefined) {
      patch.browserNotifications = data.browserNotifications;
    }
    if (data.showMessagePreview !== undefined) {
      patch.showMessagePreview = data.showMessagePreview;
    }
    if (data.soundEnabled !== undefined) patch.soundEnabled = data.soundEnabled;

    const [updated] = await db
      .update(users)
      .set(patch)
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      .returning({
        id: users.id,
        uid: users.uid,
        username: users.username,
        email: users.email,
        displayName: users.displayName,
        bio: users.bio,
        avatarUrl: users.avatarUrl,
        browserNotifications: users.browserNotifications,
        showMessagePreview: users.showMessagePreview,
        soundEnabled: users.soundEnabled,
        lastSeen: users.lastSeen,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      });

    return updated ?? null;
  } catch (error) {
    if (getPgErrorCode(error) === '23505') {
      throw new AppError(409, 'USERNAME_TAKEN', 'That username is already in use.');
    }
    return handleRepoError('repo_update_profile_failed', error);
  }
}

export async function anonymizeAndDeleteAccount(userId: string): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      const now = new Date();
      const shortId = userId.replace(/-/g, '').slice(0, 12);

      await tx
        .update(userSessions)
        .set({ revokedAt: now, socketId: null })
        .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)));

      await tx
        .update(users)
        .set({
          uid: `deleted_${userId}`,
          email: `deleted_${userId}@deleted.local`,
          username: `del_${shortId}`,
          usernameLower: `del_${shortId}`,
          displayName: 'Deleted user',
          bio: '',
          avatarUrl: null,
          browserNotifications: false,
          showMessagePreview: false,
          soundEnabled: false,
          deletedAt: now,
          updatedAt: now,
        })
        .where(eq(users.id, userId));
    });
  } catch (error) {
    return handleRepoError('repo_delete_account_failed', error);
  }
}
