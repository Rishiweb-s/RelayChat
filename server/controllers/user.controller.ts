import type { NextFunction, Response } from 'express';
import type { DbAuthRequest } from '../middleware/authContext.ts';
import {
  deleteOwnAccount,
  getPublicUser,
  listDirectoryUsers,
  updateOwnProfile,
} from '../services/user.service.ts';
import { disconnectUserSockets } from '../sockets/ioInstance.ts';

export async function listUsersController(
  req: DbAuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = typeof req.query.q === 'string' ? req.query.q : '';
    const limit = typeof req.query.limit === 'number' ? req.query.limit : 20;
    const users = await listDirectoryUsers({
      callerId: req.dbUser!.id,
      query,
      limit,
    });
    res.status(200).json({ success: true, data: { users } });
  } catch (err) {
    next(err);
  }
}

export async function getUserController(
  req: DbAuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = await getPublicUser(String(req.params.id));
    res.status(200).json({ success: true, data: { user } });
  } catch (err) {
    next(err);
  }
}

export async function updateProfileController(
  req: DbAuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = await updateOwnProfile(req.dbUser!.id, req.body);
    res.status(200).json({ success: true, data: { user } });
  } catch (err) {
    next(err);
  }
}

export async function deleteAccountController(
  req: DbAuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await deleteOwnAccount(req.dbUser!.id);
    disconnectUserSockets(req.dbUser!.id);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
