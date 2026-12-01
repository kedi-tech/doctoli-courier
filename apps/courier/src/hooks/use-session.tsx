import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { authApi, onSessionLost } from '@/api/client';
import type { CourierSession } from '@/api/contract';

export const SESSION_STORAGE_KEY = 'doctoli.courier.session';

type SessionContextValue = {
  session: CourierSession | null;
  /** True until the persisted session has been read back. */
  loading: boolean;
  /** Called after a successful OTP: keeps the session and persists it. */
  setSession: (session: CourierSession) => void;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

async function readStored(): Promise<CourierSession | null> {
  try {
    const raw = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as CourierSession) : null;
  } catch {
    return null;
  }
}

async function writeStored(session: CourierSession | null): Promise<void> {
  try {
    if (session) await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    else await AsyncStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Persistence is a convenience; the in-memory session still works.
  }
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSessionState] = useState<CourierSession | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const stored = await readStored();
        const restored = stored ? await authApi.restoreSession(stored) : null;
        if (!restored && stored) await writeStored(null);
        if (!cancelled) setSessionState(restored);
      } catch {
        if (!cancelled) setSessionState(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // The server refused the refresh token: back to sign-in.
  useEffect(
    () =>
      onSessionLost(() => {
        setSessionState(null);
        void writeStored(null);
      }),
    [],
  );

  const setSession = useCallback((next: CourierSession) => {
    setSessionState(next);
    void writeStored(next);
  }, []);

  const signOut = useCallback(async () => {
    await authApi.signOut();
    setSessionState(null);
    await writeStored(null);
  }, []);

  const value = useMemo(
    () => ({ session, loading, setSession, signOut }),
    [session, loading, setSession, signOut],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside a SessionProvider');
  return value;
}
