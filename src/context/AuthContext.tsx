import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { auth, logOut, signInWithGoogle } from '../lib/firebase';
import { relayApi, type OwnUserDto } from '../services/relayApi';

export interface NotificationPrefs {
  browserNotifications: boolean;
  showMessagePreview: boolean;
  soundEnabled: boolean;
}

const DEFAULT_PREFS: NotificationPrefs = {
  browserNotifications: true,
  showMessagePreview: true,
  soundEnabled: true,
};

interface AuthContextValue {
  user: FirebaseUser | null;
  dbUser: OwnUserDto | null;
  setDbUser: (next: OwnUserDto | null) => void;
  loading: boolean;
  error: string | null;
  clearError: () => void;
  signIn: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  prefs: NotificationPrefs;
  updatePrefs: (next: Partial<NotificationPrefs>) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [dbUser, setDbUserState] = useState<OwnUserDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<NotificationPrefs>(DEFAULT_PREFS);

  const setDbUser = useCallback((next: OwnUserDto | null) => {
    setDbUserState(next);
    if (next?.preferences) {
      setPrefs(next.preferences);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!active) return;
      setUser(currentUser);

      if (!currentUser) {
        setDbUserState(null);
        setLoading(false);
        return;
      }

      try {
        const res = await relayApi.syncAuth();
        if (active) {
          setDbUser(res.data.user);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to synchronize your account profile.',
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [setDbUser]);

  const clearError = useCallback(() => setError(null), []);

  const signIn = useCallback(async (): Promise<boolean> => {
    setError(null);
    try {
      await signInWithGoogle();
      return true;
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError('Sign-in popup was closed before completing.');
      } else if (code === 'auth/popup-blocked') {
        setError('Your browser blocked the sign-in popup. Please allow popups and try again.');
      } else {
        setError('Could not complete sign-in. Please try again.');
      }
      return false;
    }
  }, []);

  const signOutUser = useCallback(async (): Promise<void> => {
    setError(null);
    try {
      if (auth.currentUser) {
        await relayApi.logout();
      }
    } catch {
      // Proceed with local Firebase sign-out even if server revocation request fails
    }
    setDbUserState(null);
    await logOut();
  }, []);

  const updatePrefs = useCallback((next: Partial<NotificationPrefs>) => {
    setPrefs((prev) => ({ ...prev, ...next }));
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      dbUser,
      setDbUser,
      loading,
      error,
      clearError,
      signIn,
      signOutUser,
      prefs,
      updatePrefs,
    }),
    [user, dbUser, setDbUser, loading, error, clearError, signIn, signOutUser, prefs, updatePrefs],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
