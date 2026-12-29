import {
  anonymizeAndDeleteAccount,
  findPublicUserById,
  searchPublicUsers,
  updateUserProfile,
  type ProfileUpdatePayload,
} from '../repositories/user.repository.ts';
import { AppError } from '../utils/AppError.ts';

export async function listDirectoryUsers(params: {
  callerId: string;
  query: string;
  limit: number;
}) {
  return searchPublicUsers({
    excludeUserId: params.callerId,
    query: params.query,
    limit: params.limit,
  });
}

export async function getPublicUser(userId: string) {
  const user = await findPublicUserById(userId);
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User was not found.');
  }
  return user;
}

export async function updateOwnProfile(userId: string, data: ProfileUpdatePayload) {
  const updated = await updateUserProfile(userId, data);
  if (!updated) {
    throw new AppError(404, 'USER_NOT_FOUND', 'Active user account was not found.');
  }
  return {
    id: updated.id,
    username: updated.username,
    email: updated.email,
    displayName: updated.displayName,
    bio: updated.bio,
    avatarUrl: updated.avatarUrl,
    preferences: {
      browserNotifications: updated.browserNotifications,
      showMessagePreview: updated.showMessagePreview,
      soundEnabled: updated.soundEnabled,
    },
    lastSeen: updated.lastSeen,
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
  };
}

export async function deleteOwnAccount(userId: string) {
  await anonymizeAndDeleteAccount(userId);
  return { deleted: true };
}
