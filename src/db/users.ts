import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';

const sanitizeUsername = (raw: string): string => {
  const base = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 22);
  return base.length >= 3 ? base : `user_${Math.random().toString(36).slice(2, 8)}`;
};

export async function getOrCreateUserByFirebaseUid(params: {
  uid: string;
  email: string;
  displayName?: string;
  avatarUrl?: string | null;
}) {
  const normalizedEmail = params.email.trim().toLowerCase();
  const baseHandle = sanitizeUsername(
    params.displayName || normalizedEmail.split('@')[0] || 'member',
  );
  // Short deterministic suffix from UID prevents usernameLower collisions across identical names
  const suffix = params.uid.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toLowerCase() || '000001';
  const username = `${baseHandle}_${suffix}`.slice(0, 30);
  const displayName = (params.displayName?.trim() || username).slice(0, 50);

  try {
    const [record] = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: normalizedEmail,
        username,
        usernameLower: username.toLowerCase(),
        displayName,
        avatarUrl: params.avatarUrl ?? null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: normalizedEmail,
          lastSeen: new Date(),
          updatedAt: new Date(),
        },
      })
      .returning({
        id: users.id,
        uid: users.uid,
        username: users.username,
        displayName: users.displayName,
        bio: users.bio,
        avatarUrl: users.avatarUrl,
        browserNotifications: users.browserNotifications,
        showMessagePreview: users.showMessagePreview,
        soundEnabled: users.soundEnabled,
        lastSeen: users.lastSeen,
        createdAt: users.createdAt,
      });

    return record;
  } catch (error) {
    console.error('Database user upsert failed:', error instanceof Error ? error.name : 'UnknownError');
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}

export async function getPublicUserById(userId: string) {
  try {
    const [record] = await db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        bio: users.bio,
        avatarUrl: users.avatarUrl,
        lastSeen: users.lastSeen,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    return record ?? null;
  } catch (error) {
    console.error('Database user lookup failed:', error instanceof Error ? error.name : 'UnknownError');
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}
