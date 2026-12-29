import type { NextFunction, Response } from 'express';
import type { DbAuthRequest } from '../middleware/authContext.ts';
import {
  getConversationForMember,
  getUserConversations,
  startOrGetConversation,
  toggleConversationArchive,
} from '../services/conversation.service.ts';

export async function listConversationsController(
  req: DbAuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const archived = Boolean(req.query.archived);
    const query = typeof req.query.q === 'string' ? req.query.q : '';
    const limit = typeof req.query.limit === 'number' ? req.query.limit : 25;

    const conversations = await getUserConversations({
      userId: req.dbUser!.id,
      archived,
      query,
      limit,
    });
    res.status(200).json({ success: true, data: { conversations } });
  } catch (err) {
    next(err);
  }
}

export async function createConversationController(
  req: DbAuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const conversation = await startOrGetConversation(
      req.dbUser!.id,
      req.body.participantId,
    );
    res.status(201).json({ success: true, data: { conversation } });
  } catch (err) {
    next(err);
  }
}

export async function getConversationController(
  req: DbAuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const conversation = await getConversationForMember(
      String(req.params.id),
      req.dbUser!.id,
    );
    res.status(200).json({ success: true, data: { conversation } });
  } catch (err) {
    next(err);
  }
}

export async function archiveConversationController(
  req: DbAuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await toggleConversationArchive(
      String(req.params.id),
      req.dbUser!.id,
      req.body.archived,
    );
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
