import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Capability, me as meSchema, Me } from '@timetrax/shared';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from './api/client';
import { keys } from './api/keys';
import { onUnauthorized } from './auth-events';
import { resetWeekSync } from './offline/drafts';
import { clearOffline } from './offline/store';

interface Session {
  signedIn: boolean;
  me: Me | undefined;
  /** First /me check still running. */
  loading: boolean;
  signOutReason: string | undefined;
  signInAs: (userId: string) => Promise<void>;
  /** Full-page redirect to Google; comes back to `returnTo`. */
  signInWithGoogle: (returnTo: string) => void;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

/** /me decides whether there's a session: the cookie itself is httpOnly. */
async function fetchMe(): Promise<Me | null> {
  try {
    return await api<Me>('/me', { schema: meSchema });
  } catch (e) {
    if (e instanceof ApiError && e.kind === 'unauthorized') return null;
    throw e;
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [signOutReason, setSignOutReason] = useState<string>();
  // Runs offline too: with nothing cached, the person sees the sign-in page's offline note.
  const meQuery = useQuery({ queryKey: keys.me, queryFn: fetchMe, staleTime: 5 * 60_000, retry: false, networkMode: 'always' });
  const signedIn = !!meQuery.data;
  const signedInRef = useRef(signedIn);
  signedInRef.current = signedIn;

  // Drop everything but /me, then mark signed out.
  const clearSession = useCallback(() => {
    queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== keys.me[0] });
    queryClient.setQueryData(keys.me, null);
  }, [queryClient]);

  useEffect(
    () =>
      onUnauthorized(() => {
        if (!signedInRef.current) return;
        setSignOutReason('expired');
        clearSession();
      }),
    [clearSession],
  );

  // Opened offline: /me failed with no session to show. Check again once the connection returns
  // (TanStack only refetches on reconnect if it saw the connection drop).
  useEffect(() => {
    const retry = () => {
      if (queryClient.getQueryState(keys.me)?.status === 'error') void queryClient.refetchQueries({ queryKey: keys.me });
    };
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [queryClient]);

  const signInAs = useCallback(
    async (userId: string) => {
      await api('/auth/dev-login', { method: 'POST', body: { userId } });
      setSignOutReason(undefined);
      await queryClient.invalidateQueries({ queryKey: keys.me });
    },
    [queryClient],
  );

  const signInWithGoogle = useCallback((returnTo: string) => {
    window.location.assign(`/api/auth/google/start?returnTo=${encodeURIComponent(returnTo)}`);
  }, []);

  const signOut = useCallback(async () => {
    await api('/auth/sign-out', { method: 'POST' }).catch(() => undefined);
    // Drafts, queued receipts and the cached data leave the device with the person.
    await clearOffline().catch(() => undefined);
    resetWeekSync();
    setSignOutReason(undefined);
    clearSession();
  }, [clearSession]);

  const value = useMemo<Session>(
    () => ({
      signedIn,
      me: meQuery.data ?? undefined,
      loading: meQuery.isPending,
      signOutReason,
      signInAs,
      signInWithGoogle,
      signOut,
    }),
    [signedIn, meQuery.data, meQuery.isPending, signOutReason, signInAs, signInWithGoogle, signOut],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}

/** The signed-in user; only use under RequireAuth. */
export function useMe(): Me {
  const { me } = useSession();
  if (!me) throw new Error('useMe called before /me loaded');
  return me;
}

export function useCan(capability: Capability): boolean {
  return useSession().me?.capabilities.includes(capability) ?? false;
}
