import { localStorageColorSchemeManager, MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { onlineManager, QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import type { ReactNode } from 'react';
import { ApiError } from '@/lib/api/client';
import { persistOptions } from '@/lib/offline/persist';
import { SessionProvider } from '@/lib/session';
import { theme } from './theme';

// Opened offline: pause queries and show what's cached, rather than failing them.
onlineManager.setOnline(navigator.onLine);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: true,
      // Don't retry what a retry can't fix.
      retry: (count, error) => !(error instanceof ApiError && ['validation', 'forbidden', 'notFound', 'unauthorized', 'conflict'].includes(error.kind)) && count < 2,
    },
  },
});

const colorSchemeManager = localStorageColorSchemeManager({ key: 'timetrax.colorScheme' });

export function Providers({ children }: { children: ReactNode }) {
  return (
    <MantineProvider theme={theme} defaultColorScheme="light" colorSchemeManager={colorSchemeManager}>
      <Notifications position="top-right" limit={3} />
      <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
        <SessionProvider>{children}</SessionProvider>
      </PersistQueryClientProvider>
    </MantineProvider>
  );
}
