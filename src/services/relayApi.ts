import { authFetch } from '../lib/firebase';
import type { ApiEnvelope } from '../types/foundation';

export interface UserPreferencesDto {
  browserNotifications: boolean;
  showMessagePreview: boolean;
  soundEnabled: boolean;
}

export interface OwnUserDto {
  id: string;
  username: string;
  email: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  preferences: UserPreferencesDto;
  lastSeen: string;
  createdAt: string;
}

export interface PublicUserDto {
  id: string;
  username: string;
  displayName: string;
  bio?: string;
  avatarUrl: string | null;
  lastSeen: string;
}

export interface ConversationDto {
  id: string;
  lastMessageId: string | null;
  lastMessagePreview: string | null;
  lastMessageSenderId: string | null;
  lastMessageAt: string;
  isArchived: boolean;
  lastReadAt: string | null;
  peer: PublicUserDto | null;
  unreadCount: number;
}

export interface MessageReceiptDto {
  userId: string;
  deliveredAt: string | null;
  readAt: string | null;
}

export interface MessageDto {
  id: string;
  conversationId: string;
  senderId: string;
  clientMessageId: string;
  messageType: 'text' | 'image' | 'file' | 'system';
  content: string;
  attachmentUrl?: string | null;
  attachmentMimeType?: string | null;
  attachmentSizeBytes?: number | null;
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  receipts?: MessageReceiptDto[];
  status?: 'sending' | 'sent' | 'delivered' | 'read' | 'failed';
}

export class RelayApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'RelayApiError';
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(
  path: string,
  init: RequestInit = {},
): Promise<{ data: T; meta?: { hasMore?: boolean; nextCursor?: string | null } }> {
  const response = await authFetch(path, init);
  const payload = (await response.json()) as ApiEnvelope<T>;

  if (!response.ok || !payload.success) {
    const code = !payload.success ? payload.error.code : 'REQUEST_FAILED';
    const message = !payload.success ? payload.error.message : 'Request failed.';
    throw new RelayApiError(response.status, code, message);
  }

  return { data: payload.data, meta: payload.meta };
}

export const relayApi = {
  syncAuth: () => requestJson<{ user: OwnUserDto }>('/api/auth/sync', { method: 'POST' }),
  getMe: () => requestJson<{ user: OwnUserDto }>('/api/auth/me'),
  logout: () => requestJson<{ revokedCount: number }>('/api/auth/logout', { method: 'POST' }),

  searchUsers: (query: string) =>
    requestJson<{ users: PublicUserDto[] }>(
      `/api/users?q=${encodeURIComponent(query)}&limit=20`,
    ),
  updateProfile: (patch: {
    displayName?: string;
    username?: string;
    bio?: string;
    browserNotifications?: boolean;
    showMessagePreview?: boolean;
    soundEnabled?: boolean;
  }) =>
    requestJson<{ user: OwnUserDto }>('/api/users/profile', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteAccount: () =>
    requestJson<{ deleted: boolean }>('/api/users/account', { method: 'DELETE' }),

  listConversations: (params: { archived?: boolean; q?: string }) => {
    const qs = new URLSearchParams();
    qs.set('archived', String(Boolean(params.archived)));
    if (params.q?.trim()) qs.set('q', params.q.trim());
    return requestJson<{ conversations: ConversationDto[] }>(`/api/conversations?${qs}`);
  },
  createConversation: (participantId: string) =>
    requestJson<{ conversation: ConversationDto }>('/api/conversations', {
      method: 'POST',
      body: JSON.stringify({ participantId }),
    }),
  archiveConversation: (conversationId: string, archived: boolean) =>
    requestJson<{ conversationId: string; isArchived: boolean }>(
      `/api/conversations/${encodeURIComponent(conversationId)}/archive`,
      {
        method: 'PATCH',
        body: JSON.stringify({ archived }),
      },
    ),

  listMessages: (conversationId: string, cursor?: string | null) => {
    const qs = new URLSearchParams({ limit: '30' });
    if (cursor) qs.set('cursor', cursor);
    return requestJson<{ messages: MessageDto[] }>(
      `/api/messages/${encodeURIComponent(conversationId)}?${qs}`,
    );
  },
  searchMessages: (conversationId: string, query: string) =>
    requestJson<{ messages: MessageDto[]; query: string }>(
      `/api/messages/${encodeURIComponent(conversationId)}/search?q=${encodeURIComponent(query)}&limit=20`,
    ),
  sendMessage: (payload: {
    conversationId: string;
    clientMessageId: string;
    content: string;
    messageType?: 'text' | 'image' | 'file';
    attachmentUrl?: string | null;
    attachmentMimeType?: string | null;
    attachmentSizeBytes?: number | null;
  }) =>
    requestJson<{ message: MessageDto; duplicate: boolean }>('/api/messages', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  editMessage: (messageId: string, content: string) =>
    requestJson<{ message: MessageDto }>(
      `/api/messages/${encodeURIComponent(messageId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ content }),
      },
    ),
  deleteMessage: (messageId: string) =>
    requestJson<{ conversationId: string; messageId: string; deletedAt: string }>(
      `/api/messages/${encodeURIComponent(messageId)}`,
      { method: 'DELETE' },
    ),
  markRead: (messageId: string) =>
    requestJson<{ conversationId: string; markedCount: number; readAt: string }>(
      `/api/messages/${encodeURIComponent(messageId)}/read`,
      { method: 'PATCH' },
    ),
};
