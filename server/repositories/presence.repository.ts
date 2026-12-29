import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  conversationParticipants,
  messageReadReceipts,
  messages,
  users,
} from '../../src/db/schema.ts';
import { logger } from '../config/logger.ts';
import { getPgErrorCode } from '../utils/cursor.ts';

const logError = (event: string, error: unknown): void => {
  logger.error(event, {
    errorName: error instanceof Error ? error.name : 'UnknownError',
    pgCode: getPgErrorCode(error),
  });
};

export async function touchUserLastSeen(userId: string): Promise<Date> {
  const now = new Date();
  try {
    await db
      .update(users)
      .set({ lastSeen: now, updatedAt: now })
      .where(eq(users.id, userId));
  } catch (error) {
    logError('presence_touch_last_seen_failed', error);
  }
  return now;
}

export async function getPeerIdsForUser(userId: string): Promise<string[]> {
  try {
    const myConvs = await db
      .select({ conversationId: conversationParticipants.conversationId })
      .from(conversationParticipants)
      .where(eq(conversationParticipants.userId, userId));

    if (myConvs.length === 0) return [];
    const convIds = myConvs.map((c) => c.conversationId);

    const peerRows = await db
      .selectDistinct({ userId: conversationParticipants.userId })
      .from(conversationParticipants)
      .where(
        and(
          inArray(conversationParticipants.conversationId, convIds),
          ne(conversationParticipants.userId, userId),
        ),
      );

    return peerRows.map((p) => p.userId);
  } catch (error) {
    logError('presence_get_peers_failed', error);
    return [];
  }
}

export async function getAuthorizedPresencePeers(
  userId: string,
  candidateIds: string[],
): Promise<string[]> {
  if (candidateIds.length === 0) return [];
  const allPeers = new Set(await getPeerIdsForUser(userId));
  return candidateIds.filter((id) => allPeers.has(id));
}

export async function getConversationPeerId(
  conversationId: string,
  userId: string,
): Promise<string | null> {
  try {
    const [row] = await db
      .select({ userId: conversationParticipants.userId })
      .from(conversationParticipants)
      .where(
        and(
          eq(conversationParticipants.conversationId, conversationId),
          ne(conversationParticipants.userId, userId),
        ),
      )
      .limit(1);
    return row?.userId ?? null;
  } catch (error) {
    logError('presence_get_conv_peer_failed', error);
    return null;
  }
}

export async function getUserNotificationPrefs(userId: string): Promise<{
  showMessagePreview: boolean;
  browserNotifications: boolean;
}> {
  try {
    const [row] = await db
      .select({
        showMessagePreview: users.showMessagePreview,
        browserNotifications: users.browserNotifications,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    return (
      row ?? {
        showMessagePreview: true,
        browserNotifications: true,
      }
    );
  } catch (error) {
    logError('presence_get_prefs_failed', error);
    return { showMessagePreview: false, browserNotifications: true };
  }
}

export async function markMessagesDelivered(params: {
  conversationId: string;
  recipientUserId: string;
  messageIds: string[];
}): Promise<{ deliveredIds: string[]; deliveredAt: Date; senderIds: string[] }> {
  const now = new Date();
  try {
    const targets = await db
      .select({ id: messages.id, senderId: messages.senderId })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, params.conversationId),
          inArray(messages.id, params.messageIds),
          ne(messages.senderId, params.recipientUserId),
        ),
      );

    if (targets.length === 0) {
      return { deliveredIds: [], deliveredAt: now, senderIds: [] };
    }

    await db
      .insert(messageReadReceipts)
      .values(
        targets.map((m) => ({
          messageId: m.id,
          conversationId: params.conversationId,
          userId: params.recipientUserId,
          deliveredAt: now,
        })),
      )
      .onConflictDoUpdate({
        target: [messageReadReceipts.messageId, messageReadReceipts.userId],
        set: {
          deliveredAt: sql`COALESCE(${messageReadReceipts.deliveredAt}, ${now})`,
        },
      });

    return {
      deliveredIds: targets.map((m) => m.id),
      deliveredAt: now,
      senderIds: Array.from(new Set(targets.map((m) => m.senderId))),
    };
  } catch (error) {
    logError('presence_mark_delivered_failed', error);
    return { deliveredIds: [], deliveredAt: now, senderIds: [] };
  }
}
