import { QueryClient } from '@tanstack/react-query';
import type { Cell, WeekView } from '@timetrax/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cell, projectWeek, WEEK, weekView } from '@/test/fixtures';
import { mockApi } from '@/test/render';
import { keys } from '../api/keys';
import { listDrafts, readDraft, rebaseProject, syncWeek, weekSync, writeProject } from './drafts';

const USER = 'jdoe';
const PUT = `PUT /weeks/${WEEK}/timesheets`;

interface Sent {
  timesheets: { projectId: number; baseVersion: string; cells: Cell[] }[];
}

/** The server's reply to a save: each project gets a new version. */
const saved = (body: unknown): { status: number; body: WeekView } => ({
  status: 200,
  body: weekView((body as Sent).timesheets.map((t) => projectWeek(t.projectId, t.cells, { version: `${t.baseVersion}+` }))),
});

describe('hour drafts on the device', () => {
  let qc: QueryClient;
  beforeEach(() => {
    qc = new QueryClient();
  });

  it('sends edits with the version they started from, then forgets them', async () => {
    const calls = mockApi({ [PUT]: saved });
    await writeProject(USER, WEEK, 1, [cell(1, WEEK, 4)], 'v1');
    await writeProject(USER, WEEK, 1, [cell(1, WEEK, 6)], 'v2'); // later edit keeps the first base

    expect((await syncWeek(qc, USER, WEEK)).kind).toBe('saved');
    expect((calls[0]!.body as Sent).timesheets).toEqual([{ projectId: 1, baseVersion: 'v1', cells: [cell(1, WEEK, 6)] }]);
    expect(await readDraft(USER, WEEK)).toBeUndefined();
    expect(qc.getQueryData<WeekView>(keys.week(WEEK))?.projects[0]?.version).toBe('v1+');
  });

  it('keeps edits on the device while offline and sends them later', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    await writeProject(USER, WEEK, 1, [cell(1, WEEK, 4)], 'v1');
    expect((await syncWeek(qc, USER, WEEK)).kind).toBe('offline');
    expect(weekSync.get(WEEK).kind).toBe('offline');
    expect(await listDrafts(USER)).toHaveLength(1);

    mockApi({ [PUT]: saved });
    expect((await syncWeek(qc, USER, WEEK)).kind).toBe('saved');
    expect(await listDrafts(USER)).toHaveLength(0);
  });

  it('keeps an edit made during the save, based on the saved version', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        await gate;
        const { body } = saved(JSON.parse(String(init.body)));
        return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
      }),
    );
    await writeProject(USER, WEEK, 1, [cell(1, WEEK, 4)], 'v1');
    const first = syncWeek(qc, USER, WEEK);
    await new Promise((r) => setTimeout(r, 0));
    await writeProject(USER, WEEK, 1, [cell(1, WEEK, 8)], 'v1');
    release();
    await first;

    // The later edit stays, now based on what was just saved; the next sync sends it.
    expect((await readDraft(USER, WEEK))?.projects[1]).toEqual({ baseVersion: 'v1+', cells: [cell(1, WEEK, 8)] });
    await syncWeek(qc, USER, WEEK);
    expect(await readDraft(USER, WEEK)).toBeUndefined();
    const bodies = vi.mocked(fetch).mock.calls.map(([, init]) => JSON.parse(String(init!.body)) as Sent);
    expect(bodies.map((b) => b.timesheets[0]!.baseVersion)).toEqual(['v1', 'v1+']);
  });

  it('parks a conflicting project, saves the others, and resends it after Keep mine', async () => {
    const calls = mockApi({
      [PUT]: (body: unknown) =>
        (body as Sent).timesheets.some((t) => t.projectId === 2 && t.baseVersion === 'old')
          ? { status: 409, body: { title: 'Project 2 changed elsewhere.', conflicts: [{ projectId: 2, reason: 'changed' }] } }
          : saved(body),
      [`GET /weeks/${WEEK}`]: weekView([projectWeek(1), projectWeek(2, [], { version: 'theirs' })]),
    });
    await writeProject(USER, WEEK, 1, [cell(1, WEEK, 4)], 'v1');
    await writeProject(USER, WEEK, 2, [cell(1, WEEK, 2)], 'old');

    expect((await syncWeek(qc, USER, WEEK)).kind).toBe('conflict');
    const puts = () => calls.filter((c) => c.method === 'PUT').map((c) => (c.body as Sent).timesheets.map((t) => t.projectId));
    expect(puts()).toEqual([[1, 2], [1]]);
    expect((await readDraft(USER, WEEK))?.projects).toEqual({ 2: { baseVersion: 'old', cells: [cell(1, WEEK, 2)], conflict: 'changed' } });

    await rebaseProject(USER, WEEK, 2, 'theirs');
    expect((await syncWeek(qc, USER, WEEK)).kind).toBe('saved');
    expect(puts().at(-1)).toEqual([2]);
    expect(await readDraft(USER, WEEK)).toBeUndefined();
  });
});
