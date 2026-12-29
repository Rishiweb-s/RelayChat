import { and, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  conversationParticipants,
  conversations,
  messageReadReceipts,
  messages,
  users,
} from '../../src/db/schema.ts';
import { logger } from '../config/logger.ts';
import { getPgErrorCode } from '../utils/cursor.ts';

const handleRepoError = (event: string, error: unknown): never => {
  logger.error(event, {
    errorName: error instanceof Error ? error.name : 'UnknownError',
    pgCode: getPgErrorCode(error),
  });
  throw new Error('Database operation failed. Please try again later.', { cause: error });
};

export const buildParticipantKey = (userA: string, userB: string): string =>
  [userA, userB].sort().join(':');

export async function isParticipant(conversationId: string, userId: string): Promise<boolean> {
  try {
    const [row] = await db
      .select({ conversationId: conversationParticipants.conversationId })
      .from(conversationParticipants)
      .where(
        and(
          eq(conversationParticipants.conversationId, conversationId),
          eq(conversationParticipants.userId, userId),
        ),
      )
      .limit(1);
    return Boolean(row);
  } catch (error) {
    return handleRepoError('repo_check_participant_failed', error);
  }
}

export async function findOrCreateDirectConversation(userId: string, peerId: string) {
  const key = buildParticipantKey(userId, peerId);

  try {
    return await db.transaction(async (tx) => {
      await tx
        .insert(conversations)
        .values({ participantKey: key })
        .onConflictDoNothing({ target: conversations.participantKey });

      const [conv] = await tx
        .select()
        .from(conversations)
        .where(eq(conversations.participantKey, key))
        .limit(1);

      if (!conv) {
        throw new Error('Conversation creation failed');
      }

      await tx
        .insert(conversationParticipants)
        .values([
          { conversationId: conv.id, userId },
          { conversationId: conv.id, userId: peerId },
        ])
        .onConflictDoNothing();

      return conv;
    });
  } catch (error) {
    return handleRepoError('repo_create_conversation_failed', error);
  }
}

export async function getConversationDetailForMember(conversationId: string, userId: string) {
  try {
    const [membership] = await db
      .select({
        isArchived: conversationParticipants.isArchived,
        lastReadAt: conversationParticipants.lastReadAt,
      })
      .from(conversationParticipants)
      .where(
        and(
          eq(conversationParticipants.conversationId, conversationId),
          eq(conversationParticipants.userId, userId),
        ),
      )
      .limit(1);

    if (!membership) return null;

    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .limit(1);

    if (!conv) return null;

    const participants = await db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        lastSeen: users.lastSeen,
      })
      .from(conversationParticipants)
      .innerJoin(users, eq(conversationParticipants.userId, users.id))
      .where(eq(conversationParticipants.conversationId, conversationId));

    const peer = participants.find((p) => p.id !== userId) ?? participants[0] ?? null;

    return {
      id: conv.id,
      lastMessageId: conv.lastMessageId,
      lastMessagePreview: conv.lastMessagePreview,
      lastMessageSenderId: conv.lastMessageSenderId,
      lastMessageAt: conv.lastMessageAt,
      isArchived: membership.isArchived,
      lastReadAt: membership.lastReadAt,
      peer,
      createdAt: conv.createdAt,
      updatedAt: conv.updatedAt,
    };
  } catch (error) {
    return handleRepoError('repo_get_conversation_failed', error);
  }
}

export async function listConversationsForUser(params: {
  userId: string;
  archived: boolean;
  query: string;
  limit: number;
}) {
  try {
    const rows = await db
      .select({
        id: conversations.id,
        lastMessageId: conversations.lastMessageId,
        lastMessagePreview: conversations.lastMessagePreview,
        lastMessageSenderId: conversations.lastMessageSenderId,
        lastMessageAt: conversations.lastMessageAt,
        isArchived: conversationParticipants.isArchived,
        lastReadAt: conversationParticipants.lastReadAt,
        createdAt: conversations.createdAt,
        updatedAt: conversations.updatedAt,
      })
      .from(conversationParticipants)
      .innerJoin(conversations, eq(conversationParticipants.conversationId, conversations.id))
      .where(
        and(
          eq(conversationParticipants.userId, params.userId),
          eq(conversationParticipants.isArchived, params.archived),
        ),
      )
      .orderBy(desc(conversations.lastMessageAt), desc(conversations.id))
      .limit(params.limit);

    if (rows.length === 0) return [];

    const convIds = rows.map((r) => r.id);

    // Fetch peer profiles for all returned threads in one query (no N+1)
    const peerRows = await db
      .select({
        conversationId: conversationParticipants.conversationId,
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        lastSeen: users.lastSeen,
      })
      .from(conversationParticipants)
      .innerJoin(users, eq(conversationParticipants.userId, users.id))
      .where(
        and(
          inArray(conversationParticipants.conversationId, convIds),
          ne(conversationParticipants.userId, params.userId),
        ),
      );

    const peerMap = new Map(peerRows.map((p) => [p.conversationId, p]));

    // Fetch unread counts in one grouped query (incoming messages with no read receipt)
    const unreadRows = await db
      .select({
        conversationId: messages.conversationId,
        unreadCount: sql<number>`count(*)::int`,
      })
      .from(messages)
      .leftJoin(
        messageReadReceipts,
        and(
          eq(messageReadReceipts.messageId, messages.id),
          eq(messageReadReceipts.userId, params.userId),
        ),
      )
      .where(
        and(
          inArray(messages.conversationId, convIds),
          ne(messages.senderId, params.userId),
          isNull(messages.deletedAt),
          isNull(messageReadReceipts.readAt),
        ),
      )
      .groupBy(messages.conversationId);

    const unreadMap = new Map(unreadRows.map((u) => [u.conversationId, u.unreadCount]));

    const lowered = params.query.trim().toLowerCase();

    return rows
      .map((conv) => {
        const peer = peerMap.get(conv.id) ?? null;
        return {
          ...conv,
          peer: peer
            ? {
                id: peer.id,
                username: peer.username,
                displayName: peer.displayName,
                avatarUrl: peer.avatarUrl,
                lastSeen: peer.lastSeen,
              }
            : null,
          unreadCount: unreadMap.get(conv.id) ?? 0,
        };
      })
      .filter((item) => {
        if (!lowered) return true;
        return (
          item.peer?.displayName.toLowerCase().includes(lowered) ||
          item.peer?.username.toLowerCase().includes(lowered) ||
          (item.lastMessagePreview?.toLowerCase().includes(lowered) ?? false)
        );
      });
  } catch (error) {
    return handleRepoError('repo_list_conversations_failed', error);
  }
}

export async function setConversationArchived(
  conversationId: string,
  userId: string,
  archived: boolean,
) {
  try {
    const [updated] = await db
      .update(conversationParticipants)
      .set({ isArchived: archived })
      .where(
        and(
          eq(conversationParticipants.conversationId, conversationId),
          eq(conversationParticipants.userId, userId),
        ),
      )
      .returning({
        conversationId: conversationParticipants.conversationId,
        isArchived: conversationParticipants.isArchived,
      });

    return updated ?? null;
  } catch (error) {
    return handleRepoError('repo_archive_conversation_failed', error);
  }
}
