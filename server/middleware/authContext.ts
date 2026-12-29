import type { NextFunction, Response } from 'express';
import { requireAuth, type AuthRequest } from '../../src/middleware/auth.ts';
import { getOrCreateUserByFirebaseUid } from '../../src/db/users.ts';
import { findOwnUserById } from '../repositories/user.repository.ts';
import { AppError } from '../utils/AppError.ts';

export interface AuthenticatedDbUser {
  id: string;
  uid: string;
  username: string;
  email: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  browserNotifications: boolean;
  showMessagePreview: boolean;
  soundEnabled: boolean;
  lastSeen: Date;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface DbAuthRequest extends AuthRequest {
  dbUser?: AuthenticatedDbUser;
}

export const requireDbUser = async (
  req: DbAuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  await requireAuth(req, res, async () => {
    try {
      const firebaseUser = req.user;
      if (!firebaseUser?.uid) {
        next(new AppError(401, 'UNAUTHORIZED', 'Verified user identity missing.'));
        return;
      }

      const email = firebaseUser.email ?? `${firebaseUser.uid}@users.local`;
      const upserted = await getOrCreateUserByFirebaseUid({
        uid: firebaseUser.uid,
        email,
        displayName: typeof firebaseUser.name === 'string' ? firebaseUser.name : undefined,
        avatarUrl: typeof firebaseUser.picture === 'string' ? firebaseUser.picture : null,
      });

      if (!upserted) {
        next(new AppError(500, 'USER_SYNC_FAILED', 'Unable to resolve user profile.'));
        return;
      }

      const fullUser = await findOwnUserById(upserted.id);
      if (!fullUser || fullUser.deletedAt) {
        next(new AppError(403, 'ACCOUNT_DELETED', 'This account is no longer active.'));
        return;
      }

      req.dbUser = fullUser;
      next();
    } catch (err) {
      next(err);
    }
  });
};
