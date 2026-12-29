import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { io, type Socket } from 'socket.io-client';
import { useAuth } from './AuthContext';
import { API_BASE_URL } from '../lib/runtimeConfig';

export type ConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting';

export interface NotificationPayload {
  conversationId: string;
  messageId: string;
  senderName: string;
  preview?: string;
  createdAt: string;
}

interface SocketContextValue {
  socket: Socket | null;
  connectionState: ConnectionState;
  reconnectCount: number;
  onlineMap: Record<string, boolean>;
  lastSeenMap: Record<string, string>;
  subscribePresence: (userIds: string[]) => void;
}

const SocketContext = createContext<SocketContextValue | null>(null);

export function SocketProvider({ children }: { children: ReactNode }) {
  const { user, dbUser, prefs } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connectionState, setConnectionState] =
    useState<ConnectionState>('disconnected');
  const [reconnectCount, setReconnectCount] = useState(0);
  const [onlineMap, setOnlineMap] = useState<Record<string, boolean>>({});
  const [lastSeenMap, setLastSeenMap] = useState<Record<string, string>>({});

  const seenNotificationsRef = useRef<Set<string>>(new Set());
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  useEffect(() => {
    if (!user || !dbUser) {
      setSocket((prev) => {
        prev?.disconnect();
        return null;
      });
      setConnectionState('disconnected');
      setOnlineMap({});
      return;
    }

    setConnectionState('connecting');

    // Fetch a fresh short-lived Firebase ID token on initial connect AND every reconnect.
    const socketOptions = {
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
      auth: (cb: (data: { token: string }) => void) => {
        user
          .getIdToken()
          .then((token) => cb({ token }))
          .catch(() => cb({ token: '' }));
      },
    };
    const instance = API_BASE_URL ? io(API_BASE_URL, socketOptions) : io(socketOptions);

    let hadConnectedOnce = false;

    instance.on('connect', () => {
      setConnectionState('connected');
      if (hadConnectedOnce) {
        setReconnectCount((c) => c + 1);
      }
      hadConnectedOnce = true;
    });

    instance.on('disconnect', () => {
      setConnectionState('reconnecting');
    });

    instance.on('connect_error', () => {
      setConnectionState('reconnecting');
    });

    instance.io.on('reconnect_attempt', () => {
      setConnectionState('reconnecting');
    });

    instance.on('user:online', ({ userId }: { userId: string }) => {
      setOnlineMap((prev) => ({ ...prev, [userId]: true }));
    });

    instance.on(
      'user:offline',
      ({ userId, lastSeen }: { userId: string; lastSeen: string }) => {
        setOnlineMap((prev) => ({ ...prev, [userId]: false }));
        setLastSeenMap((prev) => ({ ...prev, [userId]: lastSeen }));
      },
    );

    const playNotificationChime = () => {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(587.33, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.09);
        gain.gain.setValueAtTime(0.001, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.24);
        window.setTimeout(() => {
          void ctx.close().catch(() => {});
        }, 400);
      } catch {
        // Ignore autoplay restrictions cleanly
      }
    };

    instance.on('notification:new', (payload: NotificationPayload) => {
      // Deduplicate by messageId so repeated deliveries never duplicate notifications
      if (seenNotificationsRef.current.has(payload.messageId)) return;
      seenNotificationsRef.current.add(payload.messageId);
      if (seenNotificationsRef.current.size > 200) {
        const first = seenNotificationsRef.current.values().next().value;
        if (first) seenNotificationsRef.current.delete(first);
      }

      const currentPrefs = prefsRef.current;
      if (currentPrefs.soundEnabled) {
        playNotificationChime();
      }

      if (
        !currentPrefs.browserNotifications ||
        typeof window === 'undefined' ||
        !('Notification' in window) ||
        Notification.permission !== 'granted' ||
        document.visibilityState === 'visible'
      ) {
        return;
      }

      const body =
        currentPrefs.showMessagePreview && payload.preview
          ? payload.preview
          : 'New private message';

      new Notification(payload.senderName, {
        body,
        tag: payload.messageId,
      });
    });

    setSocket(instance);

    return () => {
      instance.removeAllListeners();
      instance.disconnect();
      setSocket(null);
      setConnectionState('disconnected');
    };
  }, [user, dbUser]);

  const subscribePresence = useCallback(
    (userIds: string[]) => {
      if (!socket || connectionState !== 'connected' || userIds.length === 0) return;
      const uniqueIds = Array.from(new Set(userIds)).slice(0, 50);
      socket.emit(
        'presence:subscribe',
        { userIds: uniqueIds },
        (res?: { ok: boolean; data?: { onlineMap: Record<string, boolean> } }) => {
          if (res?.ok && res.data?.onlineMap) {
            setOnlineMap((prev) => ({ ...prev, ...res.data!.onlineMap }));
          }
        },
      );
    },
    [socket, connectionState],
  );

  const value = useMemo<SocketContextValue>(
    () => ({
      socket,
      connectionState,
      reconnectCount,
      onlineMap,
      lastSeenMap,
      subscribePresence,
    }),
    [socket, connectionState, reconnectCount, onlineMap, lastSeenMap, subscribePresence],
  );

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
}

export function useSocket(): SocketContextValue {
  const ctx = useContext(SocketContext);
  if (!ctx) {
    throw new Error('useSocket must be used within SocketProvider');
  }
  return ctx;
}
