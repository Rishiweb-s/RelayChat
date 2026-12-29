import { Router } from 'express';
import {
  archiveConversationController,
  createConversationController,
  getConversationController,
  listConversationsController,
} from '../controllers/conversation.controller.ts';
import { requireDbUser } from '../middleware/authContext.ts';
import { validateRequest } from '../middleware/validate.ts';
import {
  archiveConversationSchema,
  createConversationSchema,
  listConversationsQuerySchema,
  uuidParamSchema,
} from '../validation/api.schemas.ts';

export const conversationRouter = Router();

conversationRouter.use(requireDbUser);

conversationRouter.get(
  '/',
  validateRequest({ query: listConversationsQuerySchema }),
  listConversationsController,
);
conversationRouter.post(
  '/',
  validateRequest({ body: createConversationSchema }),
  createConversationController,
);
conversationRouter.get(
  '/:id',
  validateRequest({ params: uuidParamSchema }),
  getConversationController,
);
conversationRouter.patch(
  '/:id/archive',
  validateRequest({ params: uuidParamSchema, body: archiveConversationSchema }),
  archiveConversationController,
);
