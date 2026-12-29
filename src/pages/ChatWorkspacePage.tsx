import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Bell,
  Check,
  CheckCheck,
  Clock,
  ExternalLink,
  FileText,
  MessageSquare,
  Paperclip,
  Pencil,
  RefreshCw,
  Search,
  Send,
  Trash2,
  UserPlus,
  WifiOff,
  X,
} from '../components/Icons';
import { WorkspaceLayout } from '../components/WorkspaceLayout';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { ConversationListSkeleton } from '../components/Skeleton';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import {
  relayApi,
  type MessageDto,
  type MessageReceiptDto,
  type PublicUserDto,
} from '../services/relayApi';
import { getSafeExternalUrl } from '../utils/safeUrl';
import { messageDraftSchema, type MessageDraftValues } from '../utils/validation';

const ATTACHMENT_MIME_OPTIONS = [
  { value: 'image/png', label: 'PNG image', kind: 'image' as const },
  { value: 'image/jpeg', label: 'JPEG image', kind: 'image' as const },
  { value: 'image/webp', label: 'WebP image', kind: 'image' as const },
  { value: 'image/gif', label: 'GIF image', kind: 'image' as const },
  { value: 'application/pdf', label: 'PDF document', kind: 'file' as const },
  { value: 'text/plain', label: 'Plain text file', kind: 'file' as const },
];

type InboxFilter = 'all' | 'unread' | 'archived';

interface SocketAckResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: { code: string; message: string };
}

const FILTER_OPTIONS: { id: InboxFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'archived', label: 'Archived' },
];

const formatTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const formatLastSeen = (iso: string | undefined): string => {
  if (!iso) return 'Offline';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Offline';
  const diffMs = Date.now() - date.getTime();
  if (diffMs < 60_000) return 'Last seen just now';
  if (diffMs < 3_600_000) {
    const mins = Math.max(1, Math.floor(diffMs / 60_000));
    return `Last seen ${mins}m ago`;
  }
  const sameDay = date.toDateString() === new Date().toDateString();
  if (sameDay) {
    return `Last seen today at ${formatTime(iso)}`;
  }
  return `Last seen ${date.toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
};

const mergeMessagesIdempotent = (
  current: MessageDto[],
  incoming: MessageDto[],
): MessageDto[] => {
  const byKey = new Map<string, MessageDto>();
  const idToKey = new Map<string, string>();

  const upsert = (msg: MessageDto) => {
    const existingKey =
      (msg.clientMessageId && byKey.has(msg.clientMessageId)
        ? msg.clientMessageId
        : undefined) ?? idToKey.get(msg.id);

    if (existingKey) {
      const prev = byKey.get(existingKey)!;
      const mergedReceipts: MessageReceiptDto[] | undefined =
        msg.receipts && msg.receipts.length > 0
          ? msg.receipts
          : prev.receipts;

      const resolvedStatus: MessageDto['status'] =
        prev.status === 'read' || msg.status === 'read'
          ? 'read'
          : prev.status === 'delivered' || msg.status === 'delivered'
            ? 'delivered'
            : msg.status ?? 'sent';

      const merged: MessageDto = {
        ...prev,
        ...msg,
        receipts: mergedReceipts,
        status: resolvedStatus,
      };
      byKey.set(existingKey, merged);
      idToKey.set(merged.id, existingKey);
      return;
    }

    const key = msg.clientMessageId || msg.id;
    byKey.set(key, {
      ...msg,
      status: msg.status ?? 'sent',
    });
    idToKey.set(msg.id, key);
  };

  for (const m of current) upsert(m);
  for (const m of incoming) upsert(m);

  return Array.from(byKey.values()).sort((a, b) => {
    const tDiff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    if (tDiff !== 0) return tDiff;
    return a.id.localeCompare(b.id);
  });
};

const upsertReceiptTimestamp = (
  receipts: MessageReceiptDto[] | undefined,
  userId: string,
  patch: { deliveredAt?: string; readAt?: string },
): MessageReceiptDto[] => {
  const list = receipts ? [...receipts] : [];
  const idx = list.findIndex((r) => r.userId === userId);
  if (idx === -1) {
    list.push({
      userId,
      deliveredAt: patch.deliveredAt ?? patch.readAt ?? null,
      readAt: patch.readAt ?? null,
    });
  } else {
    list[idx] = {
      ...list[idx],
      deliveredAt: patch.deliveredAt ?? list[idx].deliveredAt ?? patch.readAt ?? null,
      readAt: patch.readAt ?? list[idx].readAt ?? null,
    };
  }
  return list;
};

export function ChatWorkspacePage() {
  const { conversationId } = useParams<{ conversationId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, dbUser, prefs } = useAuth();
  const {
    socket,
    connectionState,
    reconnectCount,
    onlineMap,
    lastSeenMap,
    subscribePresence,
  } = useSocket();

  const [filter, setFilter] = useState<InboxFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showNewChat, setShowNewChat] = useState(false);
  const [directoryQuery, setDirectoryQuery] = useState('');
  const [directoryResults, setDirectoryResults] = useState<PublicUserDto[]>([]);
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const [threadMessages, setThreadMessages] = useState<MessageDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [loadingThread, setLoadingThread] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);

  // Phase 6: in-thread search, edit/delete, and validated attachment URL state
  const [showThreadSearch, setShowThreadSearch] = useState(false);
  const [threadSearchQuery, setThreadSearchQuery] = useState('');
  const [threadSearchResults, setThreadSearchResults] = useState<MessageDto[]>([]);
  const [threadSearchLoading, setThreadSearchLoading] = useState(false);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);

  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [showAttachmentForm, setShowAttachmentForm] = useState(false);
  const [attachmentUrlInput, setAttachmentUrlInput] = useState('');
  const [attachmentMimeInput, setAttachmentMimeInput] = useState<string>('image/png');
  const [attachmentError, setAttachmentError] = useState<string | null>(null);

  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const typingStopEmitTimerRef = useRef<number | null>(null);
  const lastTypingStartEmitRef = useRef<number>(0);
  const activeConvIdRef = useRef<string | undefined>(conversationId);
  activeConvIdRef.current = conversationId;

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<MessageDraftValues>({
    resolver: zodResolver(messageDraftSchema),
    defaultValues: { content: '' },
  });

  const draftValue = watch('content') ?? '';
  const showThreadOnMobile = Boolean(conversationId);

  const conversationsQuery = useQuery({
    queryKey: ['conversations', filter === 'archived', searchQuery.trim()],
    queryFn: () =>
      relayApi.listConversations({
        archived: filter === 'archived',
        q: searchQuery.trim(),
      }),
    enabled: Boolean(user && dbUser),
  });

  const allConversations = useMemo(
    () => conversationsQuery.data?.data.conversations ?? [],
    [conversationsQuery.data],
  );

  const visibleConversations =
    filter === 'unread'
      ? allConversations.filter((c) => c.unreadCount > 0)
      : allConversations;

  const activeConversation = allConversations.find((c) => c.id === conversationId) ?? null;

  const peerIdsKey = useMemo(
    () =>
      allConversations
        .map((c) => c.peer?.id)
        .filter((id): id is string => Boolean(id))
        .sort()
        .join(','),
    [allConversations],
  );

  // Subscribe to authorized peer presence whenever peer list changes or socket reconnects
  useEffect(() => {
    if (!peerIdsKey || connectionState !== 'connected') return;
    subscribePresence(peerIdsKey.split(','));
  }, [peerIdsKey, connectionState, reconnectCount, subscribePresence]);

  // Clear ephemeral thread UI state when switching conversations
  useEffect(() => {
    setPeerTyping(false);
    setShowThreadSearch(false);
    setThreadSearchQuery('');
    setThreadSearchResults([]);
    setHighlightedMessageId(null);
    setEditingMessageId(null);
    setConfirmDeleteId(null);
    setShowAttachmentForm(false);
    setAttachmentError(null);
    if (typingTimeoutRef.current) {
      window.clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
  }, [conversationId]);

  // Debounced server-side search within the active conversation
  useEffect(() => {
    if (!showThreadSearch || !conversationId || !user || !dbUser) {
      setThreadSearchResults([]);
      setThreadSearchLoading(false);
      return;
    }
    const trimmed = threadSearchQuery.trim();
    if (!trimmed) {
      setThreadSearchResults([]);
      setThreadSearchLoading(false);
      return;
    }

    let cancelled = false;
    setThreadSearchLoading(true);
    const timer = window.setTimeout(() => {
      relayApi
        .searchMessages(conversationId, trimmed)
        .then((res) => {
          if (!cancelled) setThreadSearchResults(res.data.messages);
        })
        .catch(() => {
          if (!cancelled) setThreadSearchResults([]);
        })
        .finally(() => {
          if (!cancelled) setThreadSearchLoading(false);
        });
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [showThreadSearch, threadSearchQuery, conversationId, user, dbUser]);

  const emitTypingStop = useCallback(
    (targetConversationId: string | undefined) => {
      if (typingStopEmitTimerRef.current) {
        window.clearTimeout(typingStopEmitTimerRef.current);
        typingStopEmitTimerRef.current = null;
      }
      lastTypingStartEmitRef.current = 0;
      if (socket && connectionState === 'connected' && targetConversationId) {
        socket.emit('typing:stop', { conversationId: targetConversationId });
      }
    },
    [socket, connectionState],
  );

  const emitTypingSignal = useCallback(() => {
    if (!socket || connectionState !== 'connected' || !conversationId) return;
    const now = Date.now();
    if (now - lastTypingStartEmitRef.current > 2000) {
      lastTypingStartEmitRef.current = now;
      socket.emit('typing:start', { conversationId });
    }
    if (typingStopEmitTimerRef.current) {
      window.clearTimeout(typingStopEmitTimerRef.current);
    }
    typingStopEmitTimerRef.current = window.setTimeout(() => {
      emitTypingStop(conversationId);
    }, 2500);
  }, [socket, connectionState, conversationId, emitTypingStop]);

  // Join/leave active conversation Socket.io room (also re-joins on reconnect)
  useEffect(() => {
    if (!socket || connectionState !== 'connected' || !conversationId) return;

    socket.emit('conversation:join', { conversationId });

    return () => {
      emitTypingStop(conversationId);
      socket.emit('conversation:leave', { conversationId });
    };
  }, [socket, connectionState, conversationId, reconnectCount, emitTypingStop]);

  const markLatestIncomingRead = useCallback(
    (convId: string, messages: MessageDto[]) => {
      if (!dbUser) return;
      const lastIncoming = [...messages]
        .reverse()
        .find((m) => m.senderId !== dbUser.id && !m.id.startsWith('temp-'));
      if (!lastIncoming) return;

      if (socket && connectionState === 'connected') {
        socket.emit(
          'message:read',
          { conversationId: convId, lastReadMessageId: lastIncoming.id },
          () => {
            void queryClient.invalidateQueries({ queryKey: ['conversations'] });
          },
        );
      } else {
        void relayApi.markRead(lastIncoming.id).then(() => {
          void queryClient.invalidateQueries({ queryKey: ['conversations'] });
        });
      }
    },
    [dbUser, socket, connectionState, queryClient],
  );

  // Load initial cursor page when conversationId changes
  useEffect(() => {
    if (!conversationId || !user || !dbUser) {
      setThreadMessages([]);
      setNextCursor(null);
      setHasMoreMessages(false);
      return;
    }

    let cancelled = false;
    setLoadingThread(true);
    setActionNotice(null);

    relayApi
      .listMessages(conversationId, null)
      .then((res) => {
        if (cancelled) return;
        setThreadMessages(res.data.messages);
        setNextCursor(res.meta?.nextCursor ?? null);
        setHasMoreMessages(Boolean(res.meta?.hasMore));
        markLatestIncomingRead(conversationId, res.data.messages);

        const incomingIds = res.data.messages
          .filter((m) => m.senderId !== dbUser.id && !m.id.startsWith('temp-'))
          .map((m) => m.id)
          .slice(-50);
        if (incomingIds.length > 0 && socket && connectionState === 'connected') {
          socket.emit('message:delivered', {
            conversationId,
            messageIds: incomingIds,
          });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setActionNotice(err instanceof Error ? err.message : 'Unable to load messages.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingThread(false);
      });

    return () => {
      cancelled = true;
    };
  }, [conversationId, user, dbUser, markLatestIncomingRead, socket, connectionState]);

  // Reconnect delta sync: refetch inbox and merge latest thread messages idempotently
  useEffect(() => {
    if (reconnectCount === 0 || !user || !dbUser) return;
    void queryClient.invalidateQueries({ queryKey: ['conversations'] });

    const convId = activeConvIdRef.current;
    if (!convId) return;

    let cancelled = false;
    relayApi
      .listMessages(convId, null)
      .then((res) => {
        if (cancelled) return;
        setThreadMessages((prev) => mergeMessagesIdempotent(prev, res.data.messages));
        markLatestIncomingRead(convId, res.data.messages);
      })
      .catch(() => {
        // Non-fatal; user still has local thread state
      });

    return () => {
      cancelled = true;
    };
  }, [reconnectCount, user, dbUser, queryClient, markLatestIncomingRead]);

  // Subscribe to real-time message, receipt, and typing events
  useEffect(() => {
    if (!socket || !dbUser) return;

    const handleMessageReceived = (payload: { message: MessageDto }) => {
      const msg = payload?.message;
      if (!msg) return;

      void queryClient.invalidateQueries({ queryKey: ['conversations'] });

      const isFromOther = msg.senderId !== dbUser.id;
      if (isFromOther) {
        socket.emit('message:delivered', {
          conversationId: msg.conversationId,
          messageIds: [msg.id],
        });
      }

      if (msg.conversationId === activeConvIdRef.current) {
        setThreadMessages((prev) => mergeMessagesIdempotent(prev, [msg]));
        if (isFromOther) {
          setPeerTyping(false);
          if (typingTimeoutRef.current) {
            window.clearTimeout(typingTimeoutRef.current);
            typingTimeoutRef.current = null;
          }
          socket.emit('message:read', {
            conversationId: msg.conversationId,
            lastReadMessageId: msg.id,
          });
        }
      }
    };

    const handleMessageDelivered = (payload: {
      conversationId: string;
      messageIds: string[];
      userId: string;
      at: string;
    }) => {
      if (payload.conversationId !== activeConvIdRef.current) return;
      const deliveredSet = new Set(payload.messageIds);
      setThreadMessages((prev) =>
        prev.map((m) => {
          if (!deliveredSet.has(m.id)) return m;
          return {
            ...m,
            status: m.status === 'read' ? 'read' : 'delivered',
            receipts: upsertReceiptTimestamp(m.receipts, payload.userId, {
              deliveredAt: payload.at,
            }),
          };
        }),
      );
    };

    const handleMessageRead = (payload: {
      conversationId: string;
      lastReadMessageId: string;
      userId: string;
      at: string;
    }) => {
      if (payload.conversationId !== activeConvIdRef.current) return;
      setThreadMessages((prev) => {
        const target = prev.find((m) => m.id === payload.lastReadMessageId);
        const cutoffMs = target
          ? new Date(target.createdAt).getTime()
          : new Date(payload.at).getTime();

        return prev.map((m) => {
          if (m.senderId !== dbUser.id || m.id.startsWith('temp-')) return m;
          const msgMs = new Date(m.createdAt).getTime();
          if (msgMs > cutoffMs && m.id !== payload.lastReadMessageId) return m;
          return {
            ...m,
            status: 'read',
            receipts: upsertReceiptTimestamp(m.receipts, payload.userId, {
              readAt: payload.at,
            }),
          };
        });
      });
    };

    const handleTypingUpdate = (payload: {
      conversationId: string;
      userId: string;
      isTyping: boolean;
    }) => {
      if (
        payload.conversationId !== activeConvIdRef.current ||
        payload.userId === dbUser.id
      ) {
        return;
      }

      if (typingTimeoutRef.current) {
        window.clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }

      if (payload.isTyping) {
        setPeerTyping(true);
        typingTimeoutRef.current = window.setTimeout(() => {
          setPeerTyping(false);
          typingTimeoutRef.current = null;
        }, 4000);
      } else {
        setPeerTyping(false);
      }
    };

    const handleMessageUpdated = (payload: { message: MessageDto }) => {
      const updated = payload?.message;
      if (!updated) return;
      void queryClient.invalidateQueries({ queryKey: ['conversations'] });
      if (updated.conversationId !== activeConvIdRef.current) return;
      setThreadMessages((prev) =>
        prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m)),
      );
    };

    const handleMessageDeleted = (payload: {
      conversationId: string;
      messageId: string;
      deletedAt: string;
    }) => {
      void queryClient.invalidateQueries({ queryKey: ['conversations'] });
      if (payload.conversationId !== activeConvIdRef.current) return;
      setThreadMessages((prev) =>
        prev.map((m) =>
          m.id === payload.messageId
            ? {
                ...m,
                content: '',
                attachmentUrl: null,
                attachmentMimeType: null,
                attachmentSizeBytes: null,
                deletedAt: payload.deletedAt,
              }
            : m,
        ),
      );
    };

    socket.on('message:received', handleMessageReceived);
    socket.on('message:updated', handleMessageUpdated);
    socket.on('message:deleted', handleMessageDeleted);
    socket.on('message:delivered', handleMessageDelivered);
    socket.on('message:read', handleMessageRead);
    socket.on('typing:update', handleTypingUpdate);

    return () => {
      socket.off('message:received', handleMessageReceived);
      socket.off('message:updated', handleMessageUpdated);
      socket.off('message:deleted', handleMessageDeleted);
      socket.off('message:delivered', handleMessageDelivered);
      socket.off('message:read', handleMessageRead);
      socket.off('typing:update', handleTypingUpdate);
      if (typingTimeoutRef.current) {
        window.clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }
    };
  }, [socket, dbUser, queryClient]);

  // Smoothly keep latest message visible
  useEffect(() => {
    if (loadingThread || loadingOlder) return;
    threadEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
  }, [threadMessages.length, loadingThread, loadingOlder, peerTyping]);

  // Search user directory when New Chat panel is open
  useEffect(() => {
    if (!showNewChat || !user || !dbUser) return;
    let cancelled = false;
    setDirectoryLoading(true);
    const timer = window.setTimeout(() => {
      relayApi
        .searchUsers(directoryQuery)
        .then((res) => {
          if (!cancelled) setDirectoryResults(res.data.users);
        })
        .catch(() => {
          if (!cancelled) setDirectoryResults([]);
        })
        .finally(() => {
          if (!cancelled) setDirectoryLoading(false);
        });
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [showNewChat, directoryQuery, user, dbUser]);

  const handleLoadOlder = async () => {
    if (!conversationId || !nextCursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const res = await relayApi.listMessages(conversationId, nextCursor);
      setThreadMessages((prev) => mergeMessagesIdempotent(res.data.messages, prev));
      setNextCursor(res.meta?.nextCursor ?? null);
      setHasMoreMessages(Boolean(res.meta?.hasMore));
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'Unable to load older messages.');
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleStartConversationWith = async (peerId: string) => {
    setActionNotice(null);
    try {
      const res = await relayApi.createConversation(peerId);
      setShowNewChat(false);
      setDirectoryQuery('');
      await queryClient.invalidateQueries({ queryKey: ['conversations'] });
      navigate(`/app/conversations/${res.data.conversation.id}`);
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'Could not start conversation.');
    }
  };

  const handleToggleArchive = async () => {
    if (!activeConversation) return;
    try {
      await relayApi.archiveConversation(
        activeConversation.id,
        !activeConversation.isArchived,
      );
      await queryClient.invalidateQueries({ queryKey: ['conversations'] });
      setActionNotice(
        activeConversation.isArchived
          ? 'Conversation moved back to inbox.'
          : 'Conversation archived.',
      );
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'Unable to update archive state.');
    }
  };

  const dispatchMessage = useCallback(
    async (
      convId: string,
      clientMessageId: string,
      content: string,
      attachment?: {
        messageType: 'text' | 'image' | 'file';
        attachmentUrl: string | null;
        attachmentMimeType: string | null;
        attachmentSizeBytes: number | null;
      },
    ) => {
      const messageType = attachment?.messageType ?? 'text';
      const attachmentUrl = attachment?.attachmentUrl ?? null;
      const attachmentMimeType = attachment?.attachmentMimeType ?? null;
      const attachmentSizeBytes = attachment?.attachmentSizeBytes ?? null;

      const applySuccess = (persisted: MessageDto) => {
        setThreadMessages((prev) =>
          mergeMessagesIdempotent(prev, [{ ...persisted, status: 'sent' }]),
        );
        void queryClient.invalidateQueries({ queryKey: ['conversations'] });
      };

      const applyFailure = (message: string) => {
        setThreadMessages((prev) =>
          prev.map((m) =>
            m.clientMessageId === clientMessageId ? { ...m, status: 'failed' } : m,
          ),
        );
        setActionNotice(message);
      };

      if (socket && connectionState === 'connected') {
        const ackResult = await new Promise<SocketAckResult<{ message: MessageDto }>>(
          (resolve) => {
            const timeout = window.setTimeout(() => {
              resolve({
                ok: false,
                error: { code: 'TIMEOUT', message: 'Delivery timed out.' },
              });
            }, 8000);

            socket.emit(
              'message:send',
              {
                conversationId: convId,
                clientMessageId,
                content,
                messageType,
                attachmentUrl,
                attachmentMimeType,
                attachmentSizeBytes,
              },
              (res: SocketAckResult<{ message: MessageDto }>) => {
                window.clearTimeout(timeout);
                resolve(res);
              },
            );
          },
        );

        if (ackResult?.ok && ackResult.data?.message) {
          applySuccess(ackResult.data.message);
          return;
        }

        // Only fall back to REST if the socket timed out or errored transiently
        if (ackResult?.error?.code !== 'TIMEOUT') {
          applyFailure(ackResult?.error?.message || 'Message could not be saved.');
          return;
        }
      }

      try {
        const res = await relayApi.sendMessage({
          conversationId: convId,
          clientMessageId,
          content,
          messageType,
          attachmentUrl,
          attachmentMimeType,
          attachmentSizeBytes,
        });
        applySuccess(res.data.message);
      } catch (err) {
        applyFailure(
          err instanceof Error ? err.message : 'Message could not be saved.',
        );
      }
    },
    [socket, connectionState, queryClient],
  );

  const onSubmitMessage = async (values: MessageDraftValues) => {
    if (!conversationId || !dbUser) {
      setActionNotice('Select or start a conversation before sending a message.');
      return;
    }

    const clientMessageId = crypto.randomUUID();
    const optimistic: MessageDto = {
      id: `temp-${clientMessageId}`,
      conversationId,
      senderId: dbUser.id,
      clientMessageId,
      messageType: 'text',
      content: values.content,
      editedAt: null,
      deletedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: 'sending',
    };

    emitTypingStop(conversationId);
    setThreadMessages((prev) => [...prev, optimistic]);
    reset({ content: '' });
    setActionNotice(null);

    await dispatchMessage(conversationId, clientMessageId, values.content);
  };

  const handleSendAttachment = async () => {
    if (!conversationId || !dbUser) return;
    setAttachmentError(null);
    const safeUrl = getSafeExternalUrl(attachmentUrlInput);
    if (!safeUrl) {
      setAttachmentError('Enter a valid http:// or https:// URL.');
      return;
    }

    const mimeOption =
      ATTACHMENT_MIME_OPTIONS.find((opt) => opt.value === attachmentMimeInput) ??
      ATTACHMENT_MIME_OPTIONS[0];
    const messageType = mimeOption.kind;
    const caption = draftValue.trim();
    const clientMessageId = crypto.randomUUID();

    const optimistic: MessageDto = {
      id: `temp-${clientMessageId}`,
      conversationId,
      senderId: dbUser.id,
      clientMessageId,
      messageType,
      content: caption,
      attachmentUrl: safeUrl,
      attachmentMimeType: mimeOption.value,
      attachmentSizeBytes: null,
      editedAt: null,
      deletedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: 'sending',
    };

    setThreadMessages((prev) => [...prev, optimistic]);
    setAttachmentUrlInput('');
    setShowAttachmentForm(false);
    reset({ content: '' });
    setActionNotice(null);

    await dispatchMessage(conversationId, clientMessageId, caption, {
      messageType,
      attachmentUrl: safeUrl,
      attachmentMimeType: mimeOption.value,
      attachmentSizeBytes: null,
    });
  };

  const handleRetryMessage = async (msg: MessageDto) => {
    setActionNotice(null);
    setThreadMessages((prev) =>
      prev.map((m) =>
        m.clientMessageId === msg.clientMessageId ? { ...m, status: 'sending' } : m,
      ),
    );
    await dispatchMessage(
      msg.conversationId,
      msg.clientMessageId,
      msg.content,
      msg.attachmentUrl
        ? {
            messageType: msg.messageType === 'image' ? 'image' : 'file',
            attachmentUrl: msg.attachmentUrl,
            attachmentMimeType: msg.attachmentMimeType ?? null,
            attachmentSizeBytes: msg.attachmentSizeBytes ?? null,
          }
        : undefined,
    );
  };

  const handleStartEdit = (msg: MessageDto) => {
    setConfirmDeleteId(null);
    setEditingMessageId(msg.id);
    setEditingContent(msg.content);
  };

  const handleSaveEdit = async (messageId: string) => {
    const trimmed = editingContent.trim();
    if (!trimmed) {
      setActionNotice('Edited message cannot be empty.');
      return;
    }
    setSavingEdit(true);
    setActionNotice(null);
    try {
      const res = await relayApi.editMessage(messageId, trimmed);
      setThreadMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, ...res.data.message } : m)),
      );
      setEditingMessageId(null);
      setEditingContent('');
      void queryClient.invalidateQueries({ queryKey: ['conversations'] });
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'Unable to edit message.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async (messageId: string) => {
    setDeletingId(messageId);
    setActionNotice(null);
    try {
      const res = await relayApi.deleteMessage(messageId);
      setThreadMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...m,
                content: '',
                attachmentUrl: null,
                attachmentMimeType: null,
                attachmentSizeBytes: null,
                deletedAt: res.data.deletedAt,
              }
            : m,
        ),
      );
      setConfirmDeleteId(null);
      void queryClient.invalidateQueries({ queryKey: ['conversations'] });
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'Unable to delete message.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleJumpToMessage = (messageId: string) => {
    setHighlightedMessageId(messageId);
    const el = document.getElementById(`msg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      setActionNotice('Match found in older history. Load older messages to view it inline.');
    }
    window.setTimeout(() => {
      setHighlightedMessageId((curr) => (curr === messageId ? null : curr));
    }, 2400);
  };

  if (!user) {
    return (
      <WorkspaceLayout>
        <div className="flex flex-1 items-center justify-center p-6">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-600">
              <MessageSquare className="h-5 w-5" aria-hidden="true" />
            </div>
            <h1 className="font-display mt-4 text-xl font-semibold text-slate-950">
              Sign in to view your inbox
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Private conversations require a verified session before messages can be loaded.
            </p>
            <div className="mt-6 flex items-center justify-center gap-3">
              <Link
                to="/login"
                className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-950 hover:bg-slate-50"
              >
                Sign in
              </Link>
              <Link
                to="/register"
                className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                Create account
              </Link>
            </div>
          </div>
        </div>
      </WorkspaceLayout>
    );
  }

  const activePeerId = activeConversation?.peer?.id;
  const isActivePeerOnline = activePeerId ? Boolean(onlineMap[activePeerId]) : false;
  const activePeerLastSeen = activePeerId
    ? lastSeenMap[activePeerId] ?? activeConversation?.peer?.lastSeen
    : undefined;

  const contentField = register('content');

  return (
    <WorkspaceLayout hideMobileTopBar={showThreadOnMobile}>
      <div className="flex min-h-0 w-full flex-1">
        {/* Conversation list sidebar */}
        <section
          aria-label="Conversations"
          className={`flex w-full shrink-0 flex-col border-r border-slate-200 bg-white md:w-80 xl:w-96 ${
            showThreadOnMobile ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="border-b border-slate-200 px-4 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <h1 className="font-display text-lg font-semibold tracking-tight text-slate-950">
                Messages
              </h1>
              <button
                type="button"
                onClick={() => setShowNewChat((prev) => !prev)}
                className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
              >
                {showNewChat ? (
                  <>
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    Close
                  </>
                ) : (
                  <>
                    <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    New chat
                  </>
                )}
              </button>
            </div>

            {showNewChat ? (
              <div className="mt-3 space-y-2.5">
                <label htmlFor="directory-search" className="sr-only">
                  Search users to message
                </label>
                <input
                  id="directory-search"
                  type="search"
                  value={directoryQuery}
                  onChange={(e) => setDirectoryQuery(e.target.value)}
                  placeholder="Find people by name or handle"
                  className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                />
                <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50">
                  {directoryLoading ? (
                    <p className="px-3 py-4 text-center text-xs text-slate-500">
                      Searching directory…
                    </p>
                  ) : directoryResults.length === 0 ? (
                    <p className="px-3 py-4 text-center text-xs text-slate-500">
                      No other registered users found yet.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-200">
                      {directoryResults.map((person) => (
                        <li key={person.id}>
                          <button
                            type="button"
                            onClick={() => void handleStartConversationWith(person.id)}
                            className="flex w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-left hover:bg-white"
                          >
                            <Avatar
                              name={person.displayName}
                              src={person.avatarUrl}
                              size="sm"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium text-slate-900">
                                {person.displayName}
                              </p>
                              <p className="truncate font-mono text-xs text-slate-500">
                                @{person.username}
                              </p>
                            </div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div className="relative mt-3">
                  <label htmlFor="conversation-search" className="sr-only">
                    Search conversations
                  </label>
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="conversation-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search conversations"
                    className="min-h-10 w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                  />
                </div>

                <div
                  role="tablist"
                  aria-label="Filter conversations"
                  className="mt-3 flex items-center gap-1 rounded-lg bg-slate-100 p-1"
                >
                  {FILTER_OPTIONS.map((option) => {
                    const active = filter === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setFilter(option.id)}
                        className={`min-h-8 flex-1 cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                          active
                            ? 'bg-white text-slate-950 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <div className="flex-1 overflow-y-auto">
            {conversationsQuery.isPending ? (
              <ConversationListSkeleton />
            ) : conversationsQuery.isError ? (
              <div className="px-6 py-10 text-center">
                <p className="text-sm font-medium text-rose-700">
                  Could not load conversations
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => void conversationsQuery.refetch()}
                >
                  Retry
                </Button>
              </div>
            ) : visibleConversations.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center px-6 py-10 text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-500">
                  <MessageSquare className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="font-display mt-4 text-sm font-semibold text-slate-900">
                  {filter === 'unread'
                    ? 'All caught up'
                    : filter === 'archived'
                      ? 'No archived conversations'
                      : 'No conversations yet'}
                </h2>
                <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-500">
                  Start a private conversation with another registered user.
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-4"
                  onClick={() => setShowNewChat(true)}
                >
                  Find people
                </Button>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {visibleConversations.map((conv) => {
                  const isActive = conv.id === conversationId;
                  const peerOnline = conv.peer?.id ? Boolean(onlineMap[conv.peer.id]) : false;
                  return (
                    <li key={conv.id}>
                      <Link
                        to={`/app/conversations/${conv.id}`}
                        className={`flex items-center gap-3 px-4 py-3.5 ${
                          isActive ? 'bg-slate-100' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="relative shrink-0">
                          <Avatar
                            name={conv.peer?.displayName}
                            src={conv.peer?.avatarUrl}
                            size="md"
                          />
                          {peerOnline && (
                            <span
                              aria-label="Online"
                              className="absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white"
                            />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="truncate text-sm font-semibold text-slate-950">
                              {conv.peer?.displayName || 'Unknown user'}
                            </p>
                            <span className="shrink-0 font-mono text-[11px] text-slate-400 tabular-nums">
                              {formatTime(conv.lastMessageAt)}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center justify-between gap-2">
                            <p className="truncate text-xs text-slate-600">
                              {conv.lastMessagePreview || 'No messages yet'}
                            </p>
                            {conv.unreadCount > 0 && (
                              <span className="shrink-0 font-mono text-xs font-semibold text-blue-700 tabular-nums">
                                {conv.unreadCount}
                              </span>
                            )}
                          </div>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* Active conversation viewport */}
        <section
          aria-label="Active conversation"
          className={`min-w-0 flex-1 flex-col bg-[#F8FAFC] ${
            showThreadOnMobile ? 'flex' : 'hidden md:flex'
          }`}
        >
          <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              {showThreadOnMobile && (
                <button
                  type="button"
                  onClick={() => navigate('/app')}
                  aria-label="Back to conversations"
                  className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 md:hidden"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
              <div className="relative shrink-0">
                <Avatar
                  name={activeConversation?.peer?.displayName || user.displayName || user.email}
                  src={activeConversation?.peer?.avatarUrl || user.photoURL}
                  size="sm"
                />
                {activeConversation && isActivePeerOnline && (
                  <span
                    aria-hidden="true"
                    className="absolute right-0 bottom-0 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white"
                  />
                )}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-950">
                  {activeConversation?.peer?.displayName || 'Select a conversation'}
                </p>
                <p className="truncate text-xs text-slate-500">
                  {activeConversation ? (
                    peerTyping ? (
                      <span className="font-medium text-blue-700">Typing…</span>
                    ) : isActivePeerOnline ? (
                      <span className="font-medium text-emerald-700">Online</span>
                    ) : (
                      formatLastSeen(activePeerLastSeen)
                    )
                  ) : (
                    `Signed in as ${dbUser?.displayName || user.displayName || user.email}`
                  )}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {activeConversation && (
                <>
                  <button
                    type="button"
                    aria-label="Search in conversation"
                    aria-pressed={showThreadSearch}
                    onClick={() => {
                      setShowThreadSearch((prev) => !prev);
                      setThreadSearchQuery('');
                      setThreadSearchResults([]);
                    }}
                    className={`inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                      showThreadSearch
                        ? 'border-slate-400 bg-white text-slate-950'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Search className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden lg:inline">Search</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleArchive()}
                    className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 hover:bg-slate-50"
                  >
                    {activeConversation.isArchived ? (
                      <>
                        <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                        Unarchive
                      </>
                    ) : (
                      <>
                        <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                        Archive
                      </>
                    )}
                  </button>
                </>
              )}
              <Link
                to="/settings"
                aria-label="Notification preferences"
                className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 hover:bg-slate-50"
              >
                <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {prefs.browserNotifications ? 'Alerts on' : 'Alerts muted'}
                </span>
              </Link>
            </div>
          </header>

          {showThreadSearch && activeConversation && (
            <div className="border-b border-slate-200 bg-white px-4 py-2.5 sm:px-6">
              <div className="flex items-center gap-2">
                <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <label htmlFor="thread-search-input" className="sr-only">
                  Search messages in this conversation
                </label>
                <input
                  id="thread-search-input"
                  type="search"
                  autoFocus
                  value={threadSearchQuery}
                  onChange={(e) => setThreadSearchQuery(e.target.value)}
                  placeholder="Search messages in this conversation…"
                  className="min-h-8 flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
                <button
                  type="button"
                  aria-label="Close search"
                  onClick={() => {
                    setShowThreadSearch(false);
                    setThreadSearchQuery('');
                    setThreadSearchResults([]);
                  }}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              {threadSearchQuery.trim() && (
                <div className="mt-2 max-h-44 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50">
                  {threadSearchLoading ? (
                    <p className="px-3 py-2 text-xs text-slate-500">Searching messages…</p>
                  ) : threadSearchResults.length === 0 ? (
                    <p className="px-3 py-2 text-xs text-slate-500">
                      No matching messages found.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-200">
                      {threadSearchResults.map((hit) => (
                        <li key={hit.id}>
                          <button
                            type="button"
                            onClick={() => handleJumpToMessage(hit.id)}
                            className="flex w-full cursor-pointer items-baseline justify-between gap-3 px-3 py-2 text-left text-xs hover:bg-white"
                          >
                            <span className="truncate text-slate-800">{hit.content}</span>
                            <span className="shrink-0 font-mono text-[11px] text-slate-400 tabular-nums">
                              {formatTime(hit.createdAt)}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          {connectionState === 'reconnecting' && (
            <div
              role="status"
              className="flex items-center justify-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs font-medium text-amber-800"
            >
              <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Reconnecting to live updates… Messages will sync automatically.</span>
            </div>
          )}

          {/* Message history */}
          <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
            {!conversationId ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Select or start a conversation
                </h2>
                <p className="mt-2 max-w-sm text-sm leading-relaxed text-slate-600">
                  Exchange instant one-to-one messages with live delivery receipts, typing
                  indicators, online presence, and persistent PostgreSQL history.
                </p>
              </div>
            ) : loadingThread ? (
              <p className="py-8 text-center text-sm text-slate-500">
                Loading message history…
              </p>
            ) : (
              <div className="mx-auto max-w-3xl space-y-4">
                {hasMoreMessages && (
                  <div className="flex justify-center">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={loadingOlder}
                      onClick={() => void handleLoadOlder()}
                    >
                      {loadingOlder ? 'Loading…' : 'Load older messages'}
                    </Button>
                  </div>
                )}

                {threadMessages.length === 0 ? (
                  <p className="py-12 text-center text-sm text-slate-500">
                    No messages in this thread yet. Send the first message below.
                  </p>
                ) : (
                  threadMessages.map((msg) => {
                    const isMine = msg.senderId === dbUser?.id;
                    const peerReceipt = msg.receipts?.find((r) => r.userId !== dbUser?.id);
                    const isRead = isMine && (msg.status === 'read' || Boolean(peerReceipt?.readAt));
                    const isDelivered =
                      isMine &&
                      !isRead &&
                      (msg.status === 'delivered' || Boolean(peerReceipt?.deliveredAt));
                    const isPersisted = !msg.id.startsWith('temp-');
                    const isDeleted = Boolean(msg.deletedAt);
                    const isEditing = editingMessageId === msg.id;
                    const isHighlighted = highlightedMessageId === msg.id;
                    const safeAttachmentUrl = !isDeleted
                      ? getSafeExternalUrl(msg.attachmentUrl)
                      : null;
                    const isImageAttachment =
                      Boolean(safeAttachmentUrl) &&
                      (msg.messageType === 'image' ||
                        Boolean(msg.attachmentMimeType?.startsWith('image/')));

                    const receiptTitle = isRead
                      ? peerReceipt?.readAt
                        ? `Read at ${formatTime(peerReceipt.readAt)}`
                        : 'Read'
                      : isDelivered
                        ? peerReceipt?.deliveredAt
                          ? `Delivered at ${formatTime(peerReceipt.deliveredAt)}`
                          : 'Delivered'
                        : 'Sent';

                    return (
                      <div
                        id={`msg-${msg.id}`}
                        key={msg.clientMessageId || msg.id}
                        className={`flex flex-col rounded-xl ${
                          isMine ? 'items-end' : 'items-start'
                        } ${isHighlighted ? 'bg-amber-50 p-1.5' : ''}`}
                      >
                        <div className="flex max-w-[82%] items-start gap-1.5">
                          {isMine &&
                            isPersisted &&
                            !isDeleted &&
                            !isEditing &&
                            confirmDeleteId !== msg.id && (
                              <div className="flex shrink-0 items-center gap-0.5 pt-1">
                                {msg.content && (
                                  <button
                                    type="button"
                                    aria-label="Edit message"
                                    onClick={() => handleStartEdit(msg)}
                                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                                  >
                                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  aria-label="Delete message"
                                  onClick={() => {
                                    setEditingMessageId(null);
                                    setConfirmDeleteId(msg.id);
                                  }}
                                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            )}

                          {isEditing ? (
                            <div className="w-72 space-y-2 rounded-xl border border-blue-200 bg-white p-3 sm:w-96">
                              <label htmlFor={`edit-${msg.id}`} className="sr-only">
                                Edit message
                              </label>
                              <textarea
                                id={`edit-${msg.id}`}
                                rows={2}
                                value={editingContent}
                                onChange={(e) => setEditingContent(e.target.value)}
                                className="w-full resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                              />
                              <div className="flex justify-end gap-2">
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  disabled={savingEdit}
                                  onClick={() => {
                                    setEditingMessageId(null);
                                    setEditingContent('');
                                  }}
                                >
                                  Cancel
                                </Button>
                                <Button
                                  size="sm"
                                  disabled={savingEdit || !editingContent.trim()}
                                  onClick={() => void handleSaveEdit(msg.id)}
                                >
                                  {savingEdit ? 'Saving…' : 'Save'}
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div
                              className={`rounded-xl px-4 py-2.5 text-sm leading-relaxed ${
                                isDeleted
                                  ? 'border border-dashed border-slate-300 bg-slate-50 text-slate-500 italic'
                                  : isMine
                                    ? 'bg-blue-700 text-white'
                                    : 'border border-slate-200 bg-white text-slate-900'
                              }`}
                            >
                              {isDeleted ? (
                                <p>Message deleted</p>
                              ) : (
                                <div className="space-y-2">
                                  {safeAttachmentUrl && isImageAttachment && (
                                    <a
                                      href={safeAttachmentUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="block overflow-hidden rounded-lg border border-slate-300"
                                    >
                                      <img
                                        src={safeAttachmentUrl}
                                        alt={msg.content || 'Shared image attachment'}
                                        loading="lazy"
                                        className="max-h-60 w-auto object-cover"
                                      />
                                    </a>
                                  )}
                                  {safeAttachmentUrl && !isImageAttachment && (
                                    <a
                                      href={safeAttachmentUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
                                        isMine
                                          ? 'border-blue-500 bg-blue-800 text-white hover:bg-blue-900'
                                          : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
                                      }`}
                                    >
                                      <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                                      <span className="truncate">
                                        {msg.attachmentMimeType || 'Attachment'}
                                      </span>
                                      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    </a>
                                  )}
                                  {msg.content && (
                                    <p className="whitespace-pre-wrap break-words">
                                      {msg.content}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {confirmDeleteId === msg.id && (
                          <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs text-rose-800">
                            <span>Delete this message?</span>
                            <button
                              type="button"
                              disabled={deletingId === msg.id}
                              onClick={() => void handleConfirmDelete(msg.id)}
                              className="cursor-pointer font-semibold text-rose-700 hover:underline disabled:opacity-50"
                            >
                              {deletingId === msg.id ? 'Deleting…' : 'Delete'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="cursor-pointer text-slate-600 hover:underline"
                            >
                              Cancel
                            </button>
                          </div>
                        )}

                        <div className="mt-1 flex items-center gap-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                          <span>{formatTime(msg.createdAt)}</span>
                          {!isDeleted && msg.editedAt && (
                            <span className="font-sans text-[11px] text-slate-400">
                              Edited
                            </span>
                          )}
                          {isMine && !isDeleted && (
                            <span
                              title={receiptTitle}
                              className="inline-flex items-center gap-1"
                            >
                              {msg.status === 'sending' ? (
                                <Clock className="h-3 w-3" aria-label="Sending" />
                              ) : msg.status === 'failed' ? (
                                <>
                                  <span className="text-rose-600">Failed</span>
                                  <button
                                    type="button"
                                    onClick={() => void handleRetryMessage(msg)}
                                    className="inline-flex cursor-pointer items-center gap-0.5 text-blue-700 hover:underline focus:outline-none"
                                  >
                                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                                    Retry
                                  </button>
                                </>
                              ) : isRead ? (
                                <CheckCheck
                                  className="h-3.5 w-3.5 text-blue-700"
                                  aria-label={receiptTitle}
                                />
                              ) : isDelivered ? (
                                <CheckCheck
                                  className="h-3.5 w-3.5 text-slate-400"
                                  aria-label={receiptTitle}
                                />
                              ) : (
                                <Check className="h-3 w-3" aria-label="Sent" />
                              )}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}

                {peerTyping && (
                  <div className="flex items-start">
                    <div className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs text-slate-500">
                      {activeConversation?.peer?.displayName || 'Participant'} is typing…
                    </div>
                  </div>
                )}

                <div ref={threadEndRef} />
              </div>
            )}
          </div>

          {/* Composer */}
          <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-3 sm:px-6">
            {actionNotice && (
              <p role="status" className="mb-2 text-xs text-slate-600">
                {actionNotice}
              </p>
            )}
            {errors.content && (
              <p role="alert" className="mb-2 text-xs text-rose-700">
                {errors.content.message}
              </p>
            )}
            {showAttachmentForm && conversationId && (
              <div className="mb-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-800">
                    Share validated attachment URL
                  </p>
                  <button
                    type="button"
                    aria-label="Close attachment panel"
                    onClick={() => {
                      setShowAttachmentForm(false);
                      setAttachmentError(null);
                    }}
                    className="flex h-6 w-6 cursor-pointer items-center justify-center rounded text-slate-500 hover:bg-slate-200"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Accepts http/https image or document links validated server-side. Direct binary
                  uploads require external object storage in production.
                </p>
                <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="url"
                    value={attachmentUrlInput}
                    onChange={(e) => {
                      setAttachmentUrlInput(e.target.value);
                      setAttachmentError(null);
                    }}
                    placeholder="https://example.com/file.png"
                    className="min-h-9 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                  <select
                    aria-label="Attachment type"
                    value={attachmentMimeInput}
                    onChange={(e) => setAttachmentMimeInput(e.target.value)}
                    className="min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
                  >
                    {ATTACHMENT_MIME_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <Button
                    size="sm"
                    disabled={!attachmentUrlInput.trim()}
                    onClick={() => void handleSendAttachment()}
                  >
                    Send attachment
                  </Button>
                </div>
                {attachmentError && (
                  <p role="alert" className="mt-1.5 text-xs text-rose-700">
                    {attachmentError}
                  </p>
                )}
              </div>
            )}
            <form
              onSubmit={handleSubmit(onSubmitMessage)}
              className="flex items-end gap-2.5"
              noValidate
            >
              <button
                type="button"
                disabled={!conversationId}
                onClick={() => {
                  setShowAttachmentForm((prev) => !prev);
                  setAttachmentError(null);
                }}
                aria-label="Attach file"
                aria-pressed={showAttachmentForm}
                className={`flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:cursor-not-allowed disabled:opacity-50 ${
                  showAttachmentForm
                    ? 'border-slate-400 bg-white text-slate-950'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Paperclip className="h-4 w-4" aria-hidden="true" />
              </button>

              <div className="min-w-0 flex-1">
                <label htmlFor="message-composer" className="sr-only">
                  Write a message
                </label>
                <textarea
                  id="message-composer"
                  rows={1}
                  disabled={!conversationId}
                  placeholder={
                    conversationId
                      ? 'Write a message...'
                      : 'Select a conversation to write a message'
                  }
                  {...contentField}
                  onChange={(e) => {
                    void contentField.onChange(e);
                    if (e.target.value.trim()) {
                      emitTypingSignal();
                    } else {
                      emitTypingStop(conversationId);
                    }
                  }}
                  onBlur={(e) => {
                    void contentField.onBlur(e);
                    emitTypingStop(conversationId);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSubmit(onSubmitMessage)();
                    }
                  }}
                  className="max-h-32 min-h-11 w-full resize-none rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 disabled:bg-slate-50 disabled:text-slate-400"
                />
              </div>

              <Button
                type="submit"
                size="lg"
                disabled={!conversationId || !draftValue.trim()}
                aria-label="Send message"
                className="min-h-11 px-4"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Send</span>
              </Button>
            </form>
            <p className="mt-1.5 text-right font-mono text-[11px] text-slate-400 tabular-nums">
              {draftValue.length} / 4000
            </p>
          </div>
        </section>
      </div>
    </WorkspaceLayout>
  );
}
