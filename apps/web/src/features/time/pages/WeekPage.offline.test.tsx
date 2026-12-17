import type { Cell } from '@timetrax/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { keys } from '@/lib/api/keys';
import { readDraft, writeProject } from '@/lib/offline/drafts';
import { SessionProvider } from '@/lib/session';
import { useWeekEditor } from '../useWeekEditor';
import { cell, projectWeek, WEEK, weekView } from '@/test/fixtures';
import { ME, mockApi, renderWithProviders } from '@/test/render';
import { WeekPage } from './WeekPage';

interface Sent {
  timesheets: { projectId: number; baseVersion: string; cells: Cell[] }[];
}

const renderWeek = () => renderWithProviders(<WeekPage />, { route: `/time/${WEEK}`, path: '/time/:weekStart' });

async function typeHours(hours: string) {
  const user = userEvent.setup();
  const input = await screen.findByLabelText(/^Build, .*Dec 7.*hours/);
  await user.click(input);
  await user.keyboard(`${hours}{Enter}`);
  return user;
}

describe('Week: hours saved offline and conflicts (NF-04)', () => {
  it('keeps typed hours on the device when the save fails offline', async () => {
    mockApi({
      [`GET /weeks/${WEEK}`]: weekView([projectWeek(1)]),
      [`PUT /weeks/${WEEK}/timesheets`]: () => {
        throw new TypeError('Failed to fetch');
      },
    });
    renderWeek();
    await typeHours('4');

    expect(await screen.findByText('Offline: saved on this device', {}, { timeout: 4000 })).toBeInTheDocument();
    const draft = await readDraft(ME.userId, WEEK);
    expect(draft?.projects[1]).toMatchObject({ baseVersion: 'v1', cells: [expect.objectContaining({ billable: 4 })] });
  });

  it('holds the editor until the hours kept on the device are read', async () => {
    await writeProject(ME.userId, WEEK, 1, [cell(1, WEEK, 5)], 'v1');
    vi.stubGlobal('navigator', { ...navigator, onLine: false });
    // The week is already cached, so it renders at once; the draft arrives a moment later.
    const qc = new QueryClient();
    qc.setQueryData(keys.me, ME);
    qc.setQueryData(keys.week(WEEK), weekView([projectWeek(1)]));
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>
        <SessionProvider>{children}</SessionProvider>
      </QueryClientProvider>
    );
    const { result } = renderHook(() => useWeekEditor(WEEK), { wrapper });
    expect(result.current.ready).toBe(false); // WeekPage shows its loading state meanwhile
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.view?.projects[0]?.cells.map((c) => c.billable)).toEqual([5]);
  });

  it('shows mine against theirs and saves mine on Keep mine', async () => {
    let theirs = projectWeek(1);
    const calls = mockApi({
      [`GET /weeks/${WEEK}`]: () => ({ status: 200, body: weekView([theirs]) }),
      [`PUT /weeks/${WEEK}/timesheets`]: (body: unknown) => {
        const t = (body as Sent).timesheets[0]!;
        if (t.baseVersion !== theirs.version) return { status: 409, body: { title: 'Project 1 changed elsewhere.', conflicts: [{ projectId: 1, reason: 'changed' }] } };
        theirs = projectWeek(1, t.cells, { version: 'v3' });
        return { status: 200, body: weekView([theirs]) };
      },
    });
    renderWeek();
    await screen.findByLabelText(/^Build, .*Dec 7.*hours/);
    // Someone else saves 6 h on Monday meanwhile.
    theirs = projectWeek(1, [cell(1, WEEK, 6)], { version: 'v2' });
    const user = await typeHours('4');

    expect(await screen.findByText('1 project changed elsewhere', {}, { timeout: 4000 })).toBeInTheDocument();
    expect(await screen.findByRole('cell', { name: '4.0 h' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '6.0 h' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Keep mine' }));
    await waitFor(() => expect(screen.queryByText('1 project changed elsewhere')).not.toBeInTheDocument());
    const puts = calls.filter((c) => c.method === 'PUT').map((c) => (c.body as Sent).timesheets[0]!.baseVersion);
    expect(puts).toEqual(['v1', 'v2']);
    expect(theirs.cells.map((c) => c.billable)).toEqual([4]);
    expect(await readDraft(ME.userId, WEEK)).toBeUndefined();
  });

  it('drops mine on Use theirs', async () => {
    let theirs = projectWeek(1);
    mockApi({
      [`GET /weeks/${WEEK}`]: () => ({ status: 200, body: weekView([theirs]) }),
      [`PUT /weeks/${WEEK}/timesheets`]: () => ({ status: 409, body: { title: 'Changed elsewhere.', conflicts: [{ projectId: 1, reason: 'changed' }] } }),
    });
    renderWeek();
    await screen.findByLabelText(/^Build, .*Dec 7.*hours/);
    theirs = projectWeek(1, [cell(1, WEEK, 6)], { version: 'v2' });
    const user = await typeHours('4');

    await user.click(await screen.findByRole('button', { name: 'Use theirs' }, { timeout: 4000 }));
    await waitFor(() => expect(screen.queryByText('1 project changed elsewhere')).not.toBeInTheDocument());
    expect(await readDraft(ME.userId, WEEK)).toBeUndefined();
    expect(screen.getByLabelText(/^Build, .*Dec 7, 6\.0 hours/)).toBeInTheDocument();
  });
});
