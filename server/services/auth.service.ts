import crypto from 'node:crypto';
import type { AuthenticatedDbUser } from '../middleware/authContext.ts';
import {
  createOrTouchSession,
  revokeAllUserSessions,
} from '../repositories/session.repository.ts';

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const toSafeOwnUserDto = (user: AuthenticatedDbUser) => ({
  id: user.id,
  username: user.username,
  email: user.email,
  displayName: user.displayName,
  bio: user.bio,
  avatarUrl: user.avatarUrl,
  preferences: {
    browserNotifications: user.browserNotifications,
    showMessagePreview: user.showMessagePreview,
    soundEnabled: user.soundEnabled,
  },
  lastSeen: user.lastSeen,
  createdAt: user.createdAt,
});

export async function recordActiveSession(params: {
  userId: string;
  bearerToken: string;
  userAgent: string;
}) {
  // Store only SHA-256 hash: never persist raw tokens.
  const tokenHash = crypto
    .createHash('sha256')
    .update(params.bearerToken)
    .digest('hex');

  return createOrTouchSession({
    userId: params.userId,
    sessionTokenHash: tokenHash,
    deviceLabel: params.userAgent.slice(0, 120),
    expiresAt: new Date(Date.now() + SESSION_TTL_MS),
  });
}

export async function logoutUserSessions(userId: string) {
  const revokedCount = await revokeAllUserSessions(userId);
  return { revokedCount };
}
