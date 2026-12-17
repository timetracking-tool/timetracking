import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ME } from '@/test/render';
import { SessionProvider, useSession } from './session';

function Who() {
  const { loading, me } = useSession();
  return <p>{loading ? 'loading' : (me?.name ?? 'signed out')}</p>;
}

it('checks the session again when an app opened offline gets a connection', async () => {
  let online = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      if (!online) throw new TypeError('Failed to fetch');
      return new Response(JSON.stringify(ME), { status: 200, headers: { 'content-type': 'application/json' } });
    }),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SessionProvider>
        <Who />
      </SessionProvider>
    </QueryClientProvider>,
  );
  expect(await screen.findByText('signed out')).toBeInTheDocument();

  online = true;
  act(() => void window.dispatchEvent(new Event('online')));
  expect(await screen.findByText(ME.name)).toBeInTheDocument();
});
