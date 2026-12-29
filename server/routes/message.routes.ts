import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  deleteMessageController,
  editMessageController,
  listMessagesController,
  markReadController,
  searchMessagesController,
  sendMessageController,
} from '../controllers/message.controller.ts';
import { requireDbUser } from '../middleware/authContext.ts';
import { validateRequest } from '../middleware/validate.ts';
import {
  conversationIdParamSchema,
  editMessageSchema,
  listMessagesQuerySchema,
  searchMessagesQuerySchema,
  sendMessageSchema,
  uuidParamSchema,
} from '../validation/api.schemas.ts';

export const messageRouter = Router();

const sendLimiter = rateLimit({
  windowMs: 5 * 1000,
  limit: 15,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'You are sending messages too quickly. Please slow down.',
    },
  },
});

const mutateLimiter = rateLimit({
  windowMs: 10 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many message changes. Please try again shortly.',
    },
  },
});

messageRouter.use(requireDbUser);

messageRouter.get(
  '/:conversationId/search',
  validateRequest({ params: conversationIdParamSchema, query: searchMessagesQuerySchema }),
  searchMessagesController,
);
messageRouter.get(
  '/:conversationId',
  validateRequest({ params: conversationIdParamSchema, query: listMessagesQuerySchema }),
  listMessagesController,
);
messageRouter.post(
  '/',
  sendLimiter,
  validateRequest({ body: sendMessageSchema }),
  sendMessageController,
);
messageRouter.patch(
  '/:id/read',
  validateRequest({ params: uuidParamSchema }),
  markReadController,
);
messageRouter.patch(
  '/:id',
  mutateLimiter,
  validateRequest({ params: uuidParamSchema, body: editMessageSchema }),
  editMessageController,
);
messageRouter.delete(
  '/:id',
  mutateLimiter,
  validateRequest({ params: uuidParamSchema }),
  deleteMessageController,
);
