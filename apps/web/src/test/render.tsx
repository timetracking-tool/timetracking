import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Me } from '@timetrax/shared';
import { render } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import { theme } from '@/app/theme';
import { SessionProvider, useSession } from '@/lib/session';

export const ME: Me = {
  userId: 'jdoe',
  name: 'John Doe',
  email: 'john.doe@example.com',
  type: 'Resource',
  manager: null,
  capabilities: ['resource'],
  pendingApprovals: 0,
  preferences: { hoursFormat: 'decimal', theme: 'light', density: 'comfortable', landing: 'home' },
  favouriteProjects: [],
};

type Reply = unknown | ((body: unknown) => { status: number; body?: unknown });
export interface ApiCall {
  method: string;
  path: string;
  body: unknown;
}

/** Stubs fetch with "METHOD /path" → JSON body (or a function for status codes); records every call. */
export function mockApi(routes: Record<string, Reply>) {
  const calls: ApiCall[] = [];
  const all: Record<string, Reply> = { 'GET /me': ME, ...routes };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET';
      const path = String(url).replace(/^\/api/, '').split('?')[0]!;
      const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
      calls.push({ method, path, body });
      const reply = all[`${method} ${path}`];
      if (reply === undefined) return new Response(JSON.stringify({ title: `No mock for ${method} ${path}` }), { status: 404 });
      const { status, body: out } = typeof reply === 'function' ? (reply as (b: unknown) => { status: number; body?: unknown })(body) : { status: 200, body: reply };
      return new Response(status === 204 ? null : JSON.stringify(out ?? {}), { status, headers: { 'content-type': 'application/json' } });
    }),
  );
  return calls;
}

/** Pages call useMe(), so wait for /me like RequireAuth does. */
function SignedIn({ children }: { children: ReactNode }) {
  return useSession().me ? <>{children}</> : null;
}

/** Renders inside the app's providers at `route`, matched against `path`. */
export function renderWithProviders(ui: ReactElement, { route = '/', path = '*' }: { route?: string; path?: string } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <MantineProvider theme={theme}>
      <Notifications />
      <QueryClientProvider client={client}>
        <SessionProvider>
          <MemoryRouter initialEntries={[route]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <Routes>
              <Route path={path} element={<SignedIn>{ui}</SignedIn>} />
              <Route path="*" element={<p>Navigated away</p>} />
            </Routes>
          </MemoryRouter>
        </SessionProvider>
      </QueryClientProvider>
    </MantineProvider>,
  );
}
