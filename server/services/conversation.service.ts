import {
  findOrCreateDirectConversation,
  getConversationDetailForMember,
  isParticipant,
  listConversationsForUser,
  setConversationArchived,
} from '../repositories/conversation.repository.ts';
import { findPublicUserById } from '../repositories/user.repository.ts';
import { AppError } from '../utils/AppError.ts';

export async function startOrGetConversation(userId: string, peerId: string) {
  if (userId === peerId) {
    throw new AppError(400, 'SELF_CONVERSATION', 'You cannot start a conversation with yourself.');
  }

  const peer = await findPublicUserById(peerId);
  if (!peer) {
    throw new AppError(404, 'PEER_NOT_FOUND', 'Recipient user was not found.');
  }

  const conv = await findOrCreateDirectConversation(userId, peerId);
  const detail = await getConversationDetailForMember(conv.id, userId);
  if (!detail) {
    throw new AppError(500, 'CONVERSATION_ERROR', 'Unable to load conversation.');
  }
  return detail;
}

export async function getUserConversations(params: {
  userId: string;
  archived: boolean;
  query: string;
  limit: number;
}) {
  return listConversationsForUser(params);
}

export async function getConversationForMember(conversationId: string, userId: string) {
  const member = await isParticipant(conversationId, userId);
  if (!member) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this conversation.');
  }

  const detail = await getConversationDetailForMember(conversationId, userId);
  if (!detail) {
    throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation was not found.');
  }
  return detail;
}

export async function toggleConversationArchive(
  conversationId: string,
  userId: string,
  archived: boolean,
) {
  const member = await isParticipant(conversationId, userId);
  if (!member) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this conversation.');
  }

  const updated = await setConversationArchived(conversationId, userId, archived);
  if (!updated) {
    throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation was not found.');
  }
  return updated;
}
