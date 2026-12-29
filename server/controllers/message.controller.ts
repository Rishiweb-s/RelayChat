import type { NextFunction, Response } from 'express';
import type { DbAuthRequest } from '../middleware/authContext.ts';
import {
  deleteMessage,
  editMessage,
  getConversationMessages,
  markMessageAsRead,
  searchMessagesInConversation,
  sendPersistedMessage,
} from '../services/message.service.ts';
import { getIoServer } from '../sockets/ioInstance.ts';
import {
  emitMessageDeletedBroadcast,
  emitMessageUpdatedBroadcast,
  emitPersistedMessageBroadcast,
} from '../sockets/index.ts';
import { getConversationPeerId } from '../repositories/presence.repository.ts';

export async function listMessagesController(
  req: DbAuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : undefined;
    const limit = typeof req.query.limit === 'number' ? req.query.limit : 30;

    const result = await getConversationMessages({
      conversationId: String(req.params.conversationId),
      userId: req.dbUser!.id,
      cursor,
      limit,
    });

    res.status(200).json({
      success: true,
      data: { messages: result.messages },
      meta: result.meta,
    });
  } catch (err) {
    next(err);
  }
}

export async function searchMessagesController(
  req: DbAuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = typeof req.query.q === 'string' ? req.query.q : '';
    const limit = typeof req.query.limit === 'number' ? req.query.limit : 20;

    const messages = await searchMessagesInConversation({
      conversationId: String(req.params.conversationId),
      userId: req.dbUser!.id,
      query,
      limit,
    });

    res.status(200).json({
      success: true,
      data: { messages, query },
    });
  } catch (err) {
    next(err);
  }
}

export async function sendMessageController(
  req: DbAuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await sendPersistedMessage({
      conversationId: req.body.conversationId,
      senderId: req.dbUser!.id,
      clientMessageId: req.body.clientMessageId,
      content: req.body.content,
      messageType: req.body.messageType,
      attachmentUrl: req.body.attachmentUrl ?? null,
      attachmentMimeType: req.body.attachmentMimeType ?? null,
      attachmentSizeBytes: req.body.attachmentSizeBytes ?? null,
    });

    const io = getIoServer();
    if (io) {
      await emitPersistedMessageBroadcast({
        io,
        conversationId: req.body.conversationId,
        senderId: req.dbUser!.id,
        senderName: req.dbUser!.displayName,
        message: result.message,
        duplicate: result.duplicate,
      });
    }

    res.status(result.duplicate ? 200 : 201).json({
      success: true,
      data: {
        message: result.message,
        duplicate: result.duplicate,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function editMessageController(
  req: DbAuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const updated = await editMessage({
      messageId: String(req.params.id),
      userId: req.dbUser!.id,
      content: req.body.content,
    });

    const io = getIoServer();
    if (io) {
      await emitMessageUpdatedBroadcast({
        io,
        conversationId: updated.conversationId,
        senderId: req.dbUser!.id,
        message: updated,
      });
    }

    res.status(200).json({
      success: true,
      data: { message: updated },
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteMessageController(
  req: DbAuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await deleteMessage({
      messageId: String(req.params.id),
      userId: req.dbUser!.id,
    });

    if (!result.alreadyDeleted) {
      const io = getIoServer();
      if (io) {
        await emitMessageDeletedBroadcast({
          io,
          conversationId: result.conversationId,
          senderId: req.dbUser!.id,
          messageId: result.messageId,
          deletedAt: result.deletedAt,
        });
      }
    }

    res.status(200).json({
      success: true,
      data: {
        conversationId: result.conversationId,
        messageId: result.messageId,
        deletedAt: result.deletedAt,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function markReadController(
  req: DbAuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await markMessageAsRead(String(req.params.id), req.dbUser!.id);
    const io = getIoServer();
    if (io) {
      const peerId = await getConversationPeerId(result.conversationId, req.dbUser!.id);
      if (peerId) {
        io.to(`user:${peerId}`).emit('message:read', {
          conversationId: result.conversationId,
          lastReadMessageId: result.lastReadMessageId,
          userId: req.dbUser!.id,
          at: result.readAt.toISOString(),
        });
      }
    }
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
