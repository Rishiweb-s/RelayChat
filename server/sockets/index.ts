import type { Server as SocketIOServer, Socket } from 'socket.io';
import { adminAuth } from '../../src/lib/firebase-admin.ts';
import { getOrCreateUserByFirebaseUid } from '../../src/db/users.ts';
import { logger } from '../config/logger.ts';
import { isParticipant } from '../repositories/conversation.repository.ts';
import { findOwnUserById } from '../repositories/user.repository.ts';
import {
  getAuthorizedPresencePeers,
  getConversationPeerId,
  getPeerIdsForUser,
  getUserNotificationPrefs,
  markMessagesDelivered,
  touchUserLastSeen,
} from '../repositories/presence.repository.ts';
import {
  markMessageAsRead,
  sendPersistedMessage,
} from '../services/message.service.ts';
import { AppError } from '../utils/AppError.ts';
import { setIoServer } from './ioInstance.ts';
import { PresenceRegistry } from './presenceRegistry.ts';
import { SocketEventRateLimiter } from './rateLimiter.ts';
import {
  joinLeaveSchema,
  presenceSubscribeSchema,
  socketDeliveredSchema,
  socketReadSchema,
  socketSendMessageSchema,
  typingSchema,
} from './socket.schemas.ts';

interface SocketAckPayload<T = unknown> {
  ok: boolean;
  data?: T;
  error?: { code: string; message: string };
}

type AckFn = ((payload: SocketAckPayload) => void) | undefined;

interface AuthenticatedSocketData {
  userId: string;
  displayName: string;
  joinedConversations: Set<string>;
}

export const presenceRegistry = new PresenceRegistry();
const rateLimiter = new SocketEventRateLimiter();

const replyOk = (ack: AckFn, data: unknown): void => {
  if (typeof ack === 'function') {
    ack({ ok: true, data });
  }
};

const replyErr = (
  socket: Socket,
  event: string,
  ack: AckFn,
  code: string,
  message: string,
): void => {
  if (typeof ack === 'function') {
    ack({ ok: false, error: { code, message } });
  } else {
    socket.emit('error:event', { event, code, message });
  }
};

export async function emitPersistedMessageBroadcast(params: {
  io: SocketIOServer;
  conversationId: string;
  senderId: string;
  senderName: string;
  message: {
    id: string;
    conversationId: string;
    senderId: string;
    clientMessageId: string;
    messageType: string;
    content: string;
    attachmentUrl?: string | null;
    attachmentMimeType?: string | null;
    attachmentSizeBytes?: number | null;
    editedAt: Date | null;
    deletedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    status?: string;
  };
  duplicate: boolean;
}): Promise<void> {
  if (params.duplicate) return;

  const peerId = await getConversationPeerId(params.conversationId, params.senderId);
  const payload = { message: params.message };

  // Emit to sender's other open tabs and to the active conversation room + recipient personal room
  params.io.to(`user:${params.senderId}`).emit('message:received', payload);
  params.io.to(`conv:${params.conversationId}`).emit('message:received', payload);

  if (peerId) {
    params.io.to(`user:${peerId}`).emit('message:received', payload);

    const prefs = await getUserNotificationPrefs(peerId);
    const previewText = params.message.content
      ? params.message.content.slice(0, 120)
      : params.message.messageType === 'image'
        ? 'Photo attachment'
        : params.message.messageType === 'file'
          ? 'File attachment'
          : undefined;
    const preview = prefs.showMessagePreview ? previewText : undefined;

    params.io.to(`user:${peerId}`).emit('notification:new', {
      conversationId: params.conversationId,
      messageId: params.message.id,
      senderName: params.senderName,
      ...(preview ? { preview } : {}),
      createdAt: params.message.createdAt,
    });
  }
}

export async function emitMessageUpdatedBroadcast(params: {
  io: SocketIOServer;
  conversationId: string;
  senderId: string;
  message: {
    id: string;
    conversationId: string;
    senderId: string;
    clientMessageId: string;
    messageType: string;
    content: string;
    attachmentUrl?: string | null;
    attachmentMimeType?: string | null;
    attachmentSizeBytes?: number | null;
    editedAt: Date | null;
    deletedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  };
}): Promise<void> {
  const peerId = await getConversationPeerId(params.conversationId, params.senderId);
  const payload = { message: params.message };
  params.io.to(`user:${params.senderId}`).emit('message:updated', payload);
  params.io.to(`conv:${params.conversationId}`).emit('message:updated', payload);
  if (peerId) {
    params.io.to(`user:${peerId}`).emit('message:updated', payload);
  }
}

export async function emitMessageDeletedBroadcast(params: {
  io: SocketIOServer;
  conversationId: string;
  senderId: string;
  messageId: string;
  deletedAt: Date;
}): Promise<void> {
  const peerId = await getConversationPeerId(params.conversationId, params.senderId);
  const payload = {
    conversationId: params.conversationId,
    messageId: params.messageId,
    deletedAt: params.deletedAt.toISOString(),
  };
  params.io.to(`user:${params.senderId}`).emit('message:deleted', payload);
  params.io.to(`conv:${params.conversationId}`).emit('message:deleted', payload);
  if (peerId) {
    params.io.to(`user:${peerId}`).emit('message:deleted', payload);
  }
}

export function attachSocketEngine(io: SocketIOServer): void {
  setIoServer(io);

  // Handshake authentication middleware: fail closed on missing/invalid tokens
  io.use(async (socket, next) => {
    try {
      const token =
        typeof socket.handshake.auth?.token === 'string'
          ? socket.handshake.auth.token.trim()
          : '';
      if (!token) {
        next(new Error('UNAUTHORIZED'));
        return;
      }

      const decoded = await adminAuth.verifyIdToken(token);
      const email = decoded.email ?? `${decoded.uid}@users.local`;
      const upserted = await getOrCreateUserByFirebaseUid({
        uid: decoded.uid,
        email,
        displayName: typeof decoded.name === 'string' ? decoded.name : undefined,
        avatarUrl: typeof decoded.picture === 'string' ? decoded.picture : null,
      });

      if (!upserted) {
        next(new Error('UNAUTHORIZED'));
        return;
      }

      const dbUser = await findOwnUserById(upserted.id);
      if (!dbUser || dbUser.deletedAt) {
        next(new Error('ACCOUNT_DELETED'));
        return;
      }

      const data: AuthenticatedSocketData = {
        userId: dbUser.id,
        displayName: dbUser.displayName,
        joinedConversations: new Set<string>(),
      };
      socket.data = data;
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    const data = socket.data as AuthenticatedSocketData;
    const { userId, displayName } = data;

    void socket.join(`user:${userId}`);

    const { transitionedOnline } = presenceRegistry.addConnection(userId, socket.id);
    if (transitionedOnline) {
      void getPeerIdsForUser(userId).then((peerIds) => {
        for (const peerId of peerIds) {
          io.to(`user:${peerId}`).emit('user:online', { userId });
        }
      });
    }

    logger.info('socket_connected', { userId });

    // Join conversation room after verifying PostgreSQL membership
    socket.on('conversation:join', async (raw: unknown, ack?: AckFn) => {
      if (!rateLimiter.allow(socket.id, 'conversation:join', 20, 10_000)) {
        replyErr(socket, 'conversation:join', ack, 'RATE_LIMITED', 'Too many join requests.');
        return;
      }
      const parsed = joinLeaveSchema.safeParse(raw);
      if (!parsed.success) {
        replyErr(socket, 'conversation:join', ack, 'VALIDATION_ERROR', 'Invalid conversationId.');
        return;
      }
      const { conversationId } = parsed.data;
      try {
        const member = await isParticipant(conversationId, userId);
        if (!member) {
          replyErr(socket, 'conversation:join', ack, 'FORBIDDEN', 'Not a member of this conversation.');
          return;
        }
        await socket.join(`conv:${conversationId}`);
        data.joinedConversations.add(conversationId);
        replyOk(ack, { conversationId, joined: true });
      } catch {
        replyErr(socket, 'conversation:join', ack, 'INTERNAL_ERROR', 'Could not join conversation.');
      }
    });

    socket.on('conversation:leave', async (raw: unknown, ack?: AckFn) => {
      if (!rateLimiter.allow(socket.id, 'conversation:leave', 20, 10_000)) {
        replyErr(socket, 'conversation:leave', ack, 'RATE_LIMITED', 'Too many leave requests.');
        return;
      }
      const parsed = joinLeaveSchema.safeParse(raw);
      if (!parsed.success) {
        replyErr(socket, 'conversation:leave', ack, 'VALIDATION_ERROR', 'Invalid conversationId.');
        return;
      }
      const { conversationId } = parsed.data;
      await socket.leave(`conv:${conversationId}`);
      data.joinedConversations.delete(conversationId);
      socket.to(`conv:${conversationId}`).emit('typing:update', {
        conversationId,
        userId,
        isTyping: false,
      });
      replyOk(ack, { conversationId, left: true });
    });

    // Authoritative transactional message persistence BEFORE acknowledgement or broadcast
    socket.on('message:send', async (raw: unknown, ack?: AckFn) => {
      if (!rateLimiter.allow(socket.id, 'message:send', 15, 5_000)) {
        replyErr(socket, 'message:send', ack, 'RATE_LIMITED', 'Sending messages too quickly.');
        return;
      }
      const parsed = socketSendMessageSchema.safeParse(raw);
      if (!parsed.success) {
        replyErr(socket, 'message:send', ack, 'VALIDATION_ERROR', 'Invalid message payload.');
        return;
      }

      try {
        const result = await sendPersistedMessage({
          conversationId: parsed.data.conversationId,
          senderId: userId, // Derived strictly from verified auth session
          clientMessageId: parsed.data.clientMessageId,
          content: parsed.data.content,
          messageType: parsed.data.messageType,
          attachmentUrl: parsed.data.attachmentUrl ?? null,
          attachmentMimeType: parsed.data.attachmentMimeType ?? null,
          attachmentSizeBytes: parsed.data.attachmentSizeBytes ?? null,
        });

        replyOk(ack, { message: result.message, duplicate: result.duplicate });

        await emitPersistedMessageBroadcast({
          io,
          conversationId: parsed.data.conversationId,
          senderId: userId,
          senderName: displayName,
          message: result.message,
          duplicate: result.duplicate,
        });
      } catch (err) {
        if (err instanceof AppError) {
          replyErr(socket, 'message:send', ack, err.code, err.message);
          return;
        }
        replyErr(socket, 'message:send', ack, 'INTERNAL_ERROR', 'Message could not be persisted.');
      }
    });

    socket.on('message:delivered', async (raw: unknown, ack?: AckFn) => {
      if (!rateLimiter.allow(socket.id, 'message:delivered', 30, 5_000)) {
        replyErr(socket, 'message:delivered', ack, 'RATE_LIMITED', 'Too many delivery acks.');
        return;
      }
      const parsed = socketDeliveredSchema.safeParse(raw);
      if (!parsed.success) {
        replyErr(socket, 'message:delivered', ack, 'VALIDATION_ERROR', 'Invalid delivery payload.');
        return;
      }

      try {
        const member = await isParticipant(parsed.data.conversationId, userId);
        if (!member) {
          replyErr(socket, 'message:delivered', ack, 'FORBIDDEN', 'Not a member of this conversation.');
          return;
        }
        const updated = await markMessagesDelivered({
          conversationId: parsed.data.conversationId,
          recipientUserId: userId,
          messageIds: parsed.data.messageIds,
        });

        if (updated.deliveredIds.length > 0) {
          for (const senderId of updated.senderIds) {
            io.to(`user:${senderId}`).emit('message:delivered', {
              conversationId: parsed.data.conversationId,
              messageIds: updated.deliveredIds,
              userId,
              at: updated.deliveredAt.toISOString(),
            });
          }
        }
        replyOk(ack, { deliveredCount: updated.deliveredIds.length });
      } catch {
        replyErr(socket, 'message:delivered', ack, 'INTERNAL_ERROR', 'Delivery update failed.');
      }
    });

    socket.on('message:read', async (raw: unknown, ack?: AckFn) => {
      if (!rateLimiter.allow(socket.id, 'message:read', 20, 5_000)) {
        replyErr(socket, 'message:read', ack, 'RATE_LIMITED', 'Too many read receipt events.');
        return;
      }
      const parsed = socketReadSchema.safeParse(raw);
      if (!parsed.success) {
        replyErr(socket, 'message:read', ack, 'VALIDATION_ERROR', 'Invalid read receipt payload.');
        return;
      }

      try {
        const result = await markMessageAsRead(parsed.data.lastReadMessageId, userId);
        const peerId = await getConversationPeerId(result.conversationId, userId);
        if (peerId) {
          io.to(`user:${peerId}`).emit('message:read', {
            conversationId: result.conversationId,
            lastReadMessageId: result.lastReadMessageId,
            userId,
            at: result.readAt.toISOString(),
          });
        }
        replyOk(ack, result);
      } catch (err) {
        if (err instanceof AppError) {
          replyErr(socket, 'message:read', ack, err.code, err.message);
          return;
        }
        replyErr(socket, 'message:read', ack, 'INTERNAL_ERROR', 'Read receipt failed.');
      }
    });

    socket.on('typing:start', async (raw: unknown) => {
      if (!rateLimiter.allow(socket.id, 'typing:start', 10, 5_000)) return;
      const parsed = typingSchema.safeParse(raw);
      if (!parsed.success) return;
      const { conversationId } = parsed.data;
      if (!data.joinedConversations.has(conversationId)) {
        const member = await isParticipant(conversationId, userId);
        if (!member) return;
      }
      socket.to(`conv:${conversationId}`).emit('typing:update', {
        conversationId,
        userId,
        isTyping: true,
      });
    });

    socket.on('typing:stop', async (raw: unknown) => {
      if (!rateLimiter.allow(socket.id, 'typing:stop', 10, 5_000)) return;
      const parsed = typingSchema.safeParse(raw);
      if (!parsed.success) return;
      const { conversationId } = parsed.data;
      socket.to(`conv:${conversationId}`).emit('typing:update', {
        conversationId,
        userId,
        isTyping: false,
      });
    });

    socket.on('presence:subscribe', async (raw: unknown, ack?: AckFn) => {
      if (!rateLimiter.allow(socket.id, 'presence:subscribe', 10, 10_000)) {
        replyErr(socket, 'presence:subscribe', ack, 'RATE_LIMITED', 'Too many presence requests.');
        return;
      }
      const parsed = presenceSubscribeSchema.safeParse(raw);
      if (!parsed.success) {
        replyErr(socket, 'presence:subscribe', ack, 'VALIDATION_ERROR', 'Invalid userIds list.');
        return;
      }
      const allowedPeers = await getAuthorizedPresencePeers(userId, parsed.data.userIds);
      const onlineMap: Record<string, boolean> = {};
      for (const peerId of allowedPeers) {
        onlineMap[peerId] = presenceRegistry.isOnline(peerId);
      }
      replyOk(ack, { onlineMap });
    });

    socket.on('disconnect', () => {
      rateLimiter.clearSocket(socket.id);

      for (const conversationId of data.joinedConversations) {
        socket.to(`conv:${conversationId}`).emit('typing:update', {
          conversationId,
          userId,
          isTyping: false,
        });
      }
      data.joinedConversations.clear();

      presenceRegistry.removeConnection(userId, socket.id, () => {
        void touchUserLastSeen(userId).then(async (lastSeen) => {
          const peerIds = await getPeerIdsForUser(userId);
          for (const peerId of peerIds) {
            io.to(`user:${peerId}`).emit('user:offline', {
              userId,
              lastSeen: lastSeen.toISOString(),
            });
          }
        });
      });

      logger.info('socket_disconnected', { userId });
    });
  });
}
