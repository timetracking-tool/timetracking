import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Capability, me as meSchema, Me } from '@timetrax/shared';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api/client';
import { keys } from './api/keys';
import { getToken, onSignedOut, setToken, signOutLocally } from './auth-token';

interface Session {
  signedIn: boolean;
  me: Me | undefined;
  loading: boolean;
  signOutReason: string | undefined;
  signInAs: (userId: string) => Promise<void>;
  signOut: () => void;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [signedIn, setSignedIn] = useState(() => !!getToken());
  const [signOutReason, setSignOutReason] = useState<string>();

  useEffect(
    () =>
      onSignedOut((reason) => {
        setSignedIn(false);
        setSignOutReason(reason);
        queryClient.clear();
      }),
    [queryClient],
  );

  const meQuery = useQuery({
    queryKey: keys.me,
    queryFn: () => api<Me>('/me', { schema: meSchema }),
    enabled: signedIn,
    staleTime: 5 * 60_000,
  });

  const signInAs = useCallback(async (userId: string) => {
    const { token } = await api<{ token: string }>('/auth/dev-login', { method: 'POST', body: { userId } });
    setToken(token);
    setSignOutReason(undefined);
    setSignedIn(true);
  }, []);

  const signOut = useCallback(() => signOutLocally(), []);

  const value = useMemo<Session>(
    () => ({ signedIn, me: meQuery.data, loading: signedIn && meQuery.isPending, signOutReason, signInAs, signOut }),
    [signedIn, meQuery.data, meQuery.isPending, signOutReason, signInAs, signOut],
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
