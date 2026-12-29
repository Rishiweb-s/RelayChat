import type { NextFunction, Response } from 'express';
import type { DbAuthRequest } from '../middleware/authContext.ts';
import {
  logoutUserSessions,
  recordActiveSession,
  toSafeOwnUserDto,
} from '../services/auth.service.ts';
import { disconnectUserSockets } from '../sockets/ioInstance.ts';

export async function syncAuthController(
  req: DbAuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = req.dbUser!;
    const authHeader = req.headers.authorization ?? '';
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : '';
    if (token) {
      await recordActiveSession({
        userId: user.id,
        bearerToken: token,
        userAgent: req.headers['user-agent'] ?? '',
      });
    }

    res.status(200).json({
      success: true,
      data: { user: toSafeOwnUserDto(user) },
    });
  } catch (err) {
    next(err);
  }
}

export async function meController(
  req: DbAuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.status(200).json({
      success: true,
      data: { user: toSafeOwnUserDto(req.dbUser!) },
    });
  } catch (err) {
    next(err);
  }
}

export async function logoutController(
  req: DbAuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await logoutUserSessions(req.dbUser!.id);
    disconnectUserSockets(req.dbUser!.id);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    next(err);
  }
}
