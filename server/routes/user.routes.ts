import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  deleteAccountController,
  getUserController,
  listUsersController,
  updateProfileController,
} from '../controllers/user.controller.ts';
import { requireDbUser } from '../middleware/authContext.ts';
import { validateRequest } from '../middleware/validate.ts';
import {
  updateProfileSchema,
  usersQuerySchema,
  uuidParamSchema,
} from '../validation/api.schemas.ts';

export const userRouter = Router();

const deleteAccountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many account deletion attempts.',
    },
  },
});

userRouter.use(requireDbUser);

userRouter.get('/', validateRequest({ query: usersQuerySchema }), listUsersController);
userRouter.patch('/profile', validateRequest({ body: updateProfileSchema }), updateProfileController);
userRouter.delete('/account', deleteAccountLimiter, deleteAccountController);
userRouter.get('/:id', validateRequest({ params: uuidParamSchema }), getUserController);
