import { isParticipant } from '../repositories/conversation.repository.ts';
import {
  createMessageIdempotent,
  editMessageBySender,
  findMessageById,
  listMessagesByCursor,
  markConversationMessagesReadUpTo,
  searchConversationMessages,
  softDeleteMessageBySender,
} from '../repositories/message.repository.ts';
import { AppError } from '../utils/AppError.ts';
import { decodeMessageCursor, encodeMessageCursor } from '../utils/cursor.ts';

const formatMessageDto = (message: {
  id: string;
  conversationId: string;
  senderId: string;
  clientMessageId: string;
  messageType: 'text' | 'image' | 'file' | 'system';
  content: string;
  attachmentUrl: string | null;
  attachmentMimeType: string | null;
  attachmentSizeBytes: number | null;
  editedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}) => ({
  id: message.id,
  conversationId: message.conversationId,
  senderId: message.senderId,
  clientMessageId: message.clientMessageId,
  messageType: message.messageType,
  content: message.deletedAt ? '' : message.content,
  attachmentUrl: message.deletedAt ? null : message.attachmentUrl,
  attachmentMimeType: message.deletedAt ? null : message.attachmentMimeType,
  attachmentSizeBytes: message.deletedAt ? null : message.attachmentSizeBytes,
  editedAt: message.editedAt,
  deletedAt: message.deletedAt,
  createdAt: message.createdAt,
  updatedAt: message.updatedAt,
  status: 'sent' as const,
});

export async function sendPersistedMessage(params: {
  conversationId: string;
  senderId: string;
  clientMessageId: string;
  content: string;
  messageType: 'text' | 'image' | 'file';
  attachmentUrl?: string | null;
  attachmentMimeType?: string | null;
  attachmentSizeBytes?: number | null;
}) {
  const member = await isParticipant(params.conversationId, params.senderId);
  if (!member) {
    throw new AppError(403, 'FORBIDDEN', 'You are not a member of this conversation.');
  }

  const { message, duplicate } = await createMessageIdempotent(params);

  return {
    duplicate,
    message: formatMessageDto(message),
  };
}

export async function getConversationMessages(params: {
  conversationId: string;
  userId: string;
  cursor?: string;
  limit: number;
}) {
  const member = await isParticipant(params.conversationId, params.userId);
  if (!member) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this conversation.');
  }

  const decodedCursor = params.cursor ? decodeMessageCursor(params.cursor) : null;
  const result = await listMessagesByCursor({
    conversationId: params.conversationId,
    cursor: decodedCursor,
    limit: params.limit,
  });

  const nextCursor =
    result.hasMore && result.oldest
      ? encodeMessageCursor(result.oldest.createdAt, result.oldest.id)
      : null;

  return {
    messages: result.messages,
    meta: {
      hasMore: result.hasMore,
      nextCursor,
    },
  };
}

export async function searchMessagesInConversation(params: {
  conversationId: string;
  userId: string;
  query: string;
  limit: number;
}) {
  const member = await isParticipant(params.conversationId, params.userId);
  if (!member) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this conversation.');
  }

  const rows = await searchConversationMessages({
    conversationId: params.conversationId,
    query: params.query,
    limit: params.limit,
  });

  return rows.map((row) => formatMessageDto(row));
}

export async function editMessage(params: {
  messageId: string;
  userId: string;
  content: string;
}) {
  const target = await findMessageById(params.messageId);
  if (!target) {
    throw new AppError(404, 'MESSAGE_NOT_FOUND', 'Message was not found.');
  }

  if (target.senderId !== params.userId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only edit your own messages.');
  }

  if (target.deletedAt) {
    throw new AppError(409, 'MESSAGE_DELETED', 'Deleted messages cannot be edited.');
  }

  const updated = await editMessageBySender({
    messageId: target.id,
    conversationId: target.conversationId,
    content: params.content,
  });

  if (!updated) {
    throw new AppError(409, 'MESSAGE_DELETED', 'Message is no longer editable.');
  }

  return formatMessageDto(updated);
}

export async function deleteMessage(params: {
  messageId: string;
  userId: string;
}) {
  const target = await findMessageById(params.messageId);
  if (!target) {
    throw new AppError(404, 'MESSAGE_NOT_FOUND', 'Message was not found.');
  }

  if (target.senderId !== params.userId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only delete your own messages.');
  }

  if (target.deletedAt) {
    return {
      conversationId: target.conversationId,
      messageId: target.id,
      deletedAt: target.deletedAt,
      alreadyDeleted: true,
    };
  }

  const deleted = await softDeleteMessageBySender({
    messageId: target.id,
    conversationId: target.conversationId,
  });

  if (!deleted) {
    return {
      conversationId: target.conversationId,
      messageId: target.id,
      deletedAt: new Date(),
      alreadyDeleted: true,
    };
  }

  return {
    conversationId: deleted.conversationId,
    messageId: deleted.id,
    deletedAt: deleted.deletedAt!,
    alreadyDeleted: false,
  };
}

export async function markMessageAsRead(messageId: string, userId: string) {
  const target = await findMessageById(messageId);
  if (!target) {
    throw new AppError(404, 'MESSAGE_NOT_FOUND', 'Message was not found.');
  }

  const member = await isParticipant(target.conversationId, userId);
  if (!member) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this conversation.');
  }

  const receiptResult = await markConversationMessagesReadUpTo({
    conversationId: target.conversationId,
    userId,
    targetCreatedAt: target.createdAt,
    targetMessageId: target.id,
  });

  return {
    conversationId: target.conversationId,
    lastReadMessageId: target.id,
    markedCount: receiptResult.markedCount,
    readAt: receiptResult.readAt,
  };
}
