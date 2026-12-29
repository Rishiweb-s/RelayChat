import { and, desc, eq, ilike, inArray, isNull, lte, lt, ne, or, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  conversationParticipants,
  conversations,
  messageReadReceipts,
  messages,
} from '../../src/db/schema.ts';
import { logger } from '../config/logger.ts';
import { escapeLikePattern, getPgErrorCode, type MessageCursor } from '../utils/cursor.ts';

const handleRepoError = (event: string, error: unknown): never => {
  logger.error(event, {
    errorName: error instanceof Error ? error.name : 'UnknownError',
    pgCode: getPgErrorCode(error),
  });
  throw new Error('Database operation failed. Please try again later.', { cause: error });
};

const buildMessagePreview = (
  content: string,
  messageType: 'text' | 'image' | 'file' | 'system',
): string => {
  if (content) {
    return content.length > 120 ? `${content.slice(0, 117)}...` : content;
  }
  if (messageType === 'image') return 'Photo attachment';
  if (messageType === 'file') return 'File attachment';
  return '';
};

export async function createMessageIdempotent(params: {
  conversationId: string;
  senderId: string;
  clientMessageId: string;
  content: string;
  messageType: 'text' | 'image' | 'file';
  attachmentUrl?: string | null;
  attachmentMimeType?: string | null;
  attachmentSizeBytes?: number | null;
}) {
  try {
    return await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(messages)
        .values({
          conversationId: params.conversationId,
          senderId: params.senderId,
          clientMessageId: params.clientMessageId,
          content: params.content,
          messageType: params.messageType,
          attachmentUrl: params.attachmentUrl ?? null,
          attachmentMimeType: params.attachmentMimeType ?? null,
          attachmentSizeBytes: params.attachmentSizeBytes ?? null,
        })
        .onConflictDoNothing({
          target: [messages.conversationId, messages.clientMessageId],
        })
        .returning();

      if (!inserted) {
        const [existing] = await tx
          .select()
          .from(messages)
          .where(
            and(
              eq(messages.conversationId, params.conversationId),
              eq(messages.clientMessageId, params.clientMessageId),
            ),
          )
          .limit(1);

        if (!existing) {
          throw new Error('Failed to load existing idempotent message');
        }
        return { message: existing, duplicate: true };
      }

      // Conditionally update thread preview only if this message is not older than current head
      const preview = buildMessagePreview(params.content, params.messageType);

      await tx
        .update(conversations)
        .set({
          lastMessageId: inserted.id,
          lastMessagePreview: preview,
          lastMessageSenderId: params.senderId,
          lastMessageAt: inserted.createdAt,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(conversations.id, params.conversationId),
            lte(conversations.lastMessageAt, inserted.createdAt),
          ),
        );

      return { message: inserted, duplicate: false };
    });
  } catch (error) {
    return handleRepoError('repo_create_message_failed', error);
  }
}

export async function listMessagesByCursor(params: {
  conversationId: string;
  cursor: MessageCursor | null;
  limit: number;
}) {
  try {
    const whereClause = params.cursor
      ? and(
          eq(messages.conversationId, params.conversationId),
          or(
            lt(messages.createdAt, params.cursor.createdAt),
            and(
              eq(messages.createdAt, params.cursor.createdAt),
              lt(messages.id, params.cursor.id),
            ),
          ),
        )
      : eq(messages.conversationId, params.conversationId);

    const rows = await db
      .select()
      .from(messages)
      .where(whereClause)
      .orderBy(desc(messages.createdAt), desc(messages.id))
      .limit(params.limit + 1);

    const hasMore = rows.length > params.limit;
    const pageRows = hasMore ? rows.slice(0, params.limit) : rows;
    const oldest = pageRows.length > 0 ? pageRows[pageRows.length - 1] : null;

    // Fetch read/delivery receipts for page messages in one query
    const msgIds = pageRows.map((m) => m.id);
    const receipts =
      msgIds.length > 0
        ? await db
            .select()
            .from(messageReadReceipts)
            .where(inArray(messageReadReceipts.messageId, msgIds))
        : [];

    const receiptsByMessage = new Map<string, typeof receipts>();
    for (const r of receipts) {
      const list = receiptsByMessage.get(r.messageId) ?? [];
      list.push(r);
      receiptsByMessage.set(r.messageId, list);
    }

    // Reverse to chronological oldest -> newest for display inside thread
    const ordered = [...pageRows].reverse().map((m) => ({
      id: m.id,
      conversationId: m.conversationId,
      senderId: m.senderId,
      clientMessageId: m.clientMessageId,
      messageType: m.messageType,
      content: m.deletedAt ? '' : m.content,
      attachmentUrl: m.deletedAt ? null : m.attachmentUrl,
      attachmentMimeType: m.deletedAt ? null : m.attachmentMimeType,
      attachmentSizeBytes: m.deletedAt ? null : m.attachmentSizeBytes,
      editedAt: m.editedAt,
      deletedAt: m.deletedAt,
      createdAt: m.createdAt,
      updatedAt: m.updatedAt,
      receipts: (receiptsByMessage.get(m.id) ?? []).map((r) => ({
        userId: r.userId,
        deliveredAt: r.deliveredAt,
        readAt: r.readAt,
      })),
    }));

    return {
      messages: ordered,
      hasMore,
      oldest,
    };
  } catch (error) {
    return handleRepoError('repo_list_messages_failed', error);
  }
}

export async function searchConversationMessages(params: {
  conversationId: string;
  query: string;
  limit: number;
}) {
  try {
    const pattern = `%${escapeLikePattern(params.query)}%`;
    const rows = await db
      .select({
        id: messages.id,
        conversationId: messages.conversationId,
        senderId: messages.senderId,
        clientMessageId: messages.clientMessageId,
        messageType: messages.messageType,
        content: messages.content,
        attachmentUrl: messages.attachmentUrl,
        attachmentMimeType: messages.attachmentMimeType,
        attachmentSizeBytes: messages.attachmentSizeBytes,
        editedAt: messages.editedAt,
        deletedAt: messages.deletedAt,
        createdAt: messages.createdAt,
        updatedAt: messages.updatedAt,
      })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, params.conversationId),
          isNull(messages.deletedAt),
          ilike(messages.content, pattern),
        ),
      )
      .orderBy(desc(messages.createdAt), desc(messages.id))
      .limit(params.limit);

    return rows;
  } catch (error) {
    return handleRepoError('repo_search_messages_failed', error);
  }
}

export async function findMessageById(messageId: string) {
  try {
    const [row] = await db
      .select()
      .from(messages)
      .where(eq(messages.id, messageId))
      .limit(1);
    return row ?? null;
  } catch (error) {
    return handleRepoError('repo_find_message_failed', error);
  }
}

export async function editMessageBySender(params: {
  messageId: string;
  conversationId: string;
  content: string;
}) {
  try {
    return await db.transaction(async (tx) => {
      const now = new Date();
      const [updated] = await tx
        .update(messages)
        .set({
          content: params.content,
          editedAt: now,
          updatedAt: now,
        })
        .where(and(eq(messages.id, params.messageId), isNull(messages.deletedAt)))
        .returning();

      if (!updated) return null;

      // Keep conversation preview aligned when editing the latest message
      const preview = buildMessagePreview(updated.content, updated.messageType);
      await tx
        .update(conversations)
        .set({
          lastMessagePreview: preview,
          updatedAt: now,
        })
        .where(
          and(
            eq(conversations.id, params.conversationId),
            eq(conversations.lastMessageId, updated.id),
          ),
        );

      return updated;
    });
  } catch (error) {
    return handleRepoError('repo_edit_message_failed', error);
  }
}

export async function softDeleteMessageBySender(params: {
  messageId: string;
  conversationId: string;
}) {
  try {
    return await db.transaction(async (tx) => {
      const now = new Date();
      const [deleted] = await tx
        .update(messages)
        .set({
          content: '',
          attachmentUrl: null,
          attachmentMimeType: null,
          attachmentSizeBytes: null,
          deletedAt: now,
          updatedAt: now,
        })
        .where(and(eq(messages.id, params.messageId), isNull(messages.deletedAt)))
        .returning();

      if (!deleted) return null;

      await tx
        .update(conversations)
        .set({
          lastMessagePreview: 'Message deleted',
          updatedAt: now,
        })
        .where(
          and(
            eq(conversations.id, params.conversationId),
            eq(conversations.lastMessageId, deleted.id),
          ),
        );

      return deleted;
    });
  } catch (error) {
    return handleRepoError('repo_delete_message_failed', error);
  }
}

export async function markConversationMessagesReadUpTo(params: {
  conversationId: string;
  userId: string;
  targetCreatedAt: Date;
  targetMessageId: string;
}) {
  try {
    return await db.transaction(async (tx) => {
      const now = new Date();

      const unreadTargets = await tx
        .select({ id: messages.id })
        .from(messages)
        .where(
          and(
            eq(messages.conversationId, params.conversationId),
            ne(messages.senderId, params.userId),
            isNull(messages.deletedAt),
            or(
              lt(messages.createdAt, params.targetCreatedAt),
              and(
                eq(messages.createdAt, params.targetCreatedAt),
                lte(messages.id, params.targetMessageId),
              ),
            ),
          ),
        );

      if (unreadTargets.length > 0) {
        await tx
          .insert(messageReadReceipts)
          .values(
            unreadTargets.map((m) => ({
              messageId: m.id,
              conversationId: params.conversationId,
              userId: params.userId,
              deliveredAt: now,
              readAt: now,
            })),
          )
          .onConflictDoUpdate({
            target: [messageReadReceipts.messageId, messageReadReceipts.userId],
            set: {
              deliveredAt: sql`COALESCE(${messageReadReceipts.deliveredAt}, ${now})`,
              readAt: sql`COALESCE(${messageReadReceipts.readAt}, ${now})`,
            },
          });
      }

      await tx
        .update(conversationParticipants)
        .set({
          lastReadAt: sql`GREATEST(COALESCE(${conversationParticipants.lastReadAt}, ${params.targetCreatedAt}), ${params.targetCreatedAt})`,
        })
        .where(
          and(
            eq(conversationParticipants.conversationId, params.conversationId),
            eq(conversationParticipants.userId, params.userId),
          ),
        );

      return {
        markedCount: unreadTargets.length,
        readAt: now,
      };
    });
  } catch (error) {
    return handleRepoError('repo_mark_read_failed', error);
  }
}
