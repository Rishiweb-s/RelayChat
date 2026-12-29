import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  logoutController,
  meController,
  syncAuthController,
} from '../controllers/auth.controller.ts';
import { requireDbUser } from '../middleware/authContext.ts';
import { validateRequest } from '../middleware/validate.ts';
import { logoutSchema } from '../validation/api.schemas.ts';

export const authRouter = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many authentication requests. Try again shortly.',
    },
  },
});

authRouter.post('/sync', authLimiter, requireDbUser, syncAuthController);
authRouter.get('/me', requireDbUser, meController);
authRouter.post(
  '/logout',
  authLimiter,
  requireDbUser,
  validateRequest({ body: logoutSchema }),
  logoutController,
);
