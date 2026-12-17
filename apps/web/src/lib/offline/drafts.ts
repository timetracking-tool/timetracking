import type { QueryClient } from '@tanstack/react-query';
import type { Cell, SaveConflict, WeekView } from '@timetrax/shared';
import { api, ApiError } from '../api/client';
import { keys } from '../api/keys';
import { feed, idb, offlineChanged, serial } from './store';

/**
 * Hour drafts kept on the device until the server has them (NF-04).
 * Every edit is written here first; syncWeek is the only thing that saves hours.
 */

export interface ProjectDraft {
  /** The server version the edits started from. */
  baseVersion: string;
  cells: Cell[];
  /** Set by a 409 until the person chooses; not sent meanwhile. */
  conflict?: SaveConflict['reason'];
}

export interface WeekDraft {
  userId: string;
  weekStart: string;
  editedAt: number;
  projects: Record<number, ProjectDraft>;
}

export type WeekSync =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'saved'; at: Date }
  | { kind: 'offline' }
  | { kind: 'conflict' }
  | { kind: 'error'; message: string };

const draftKey = (userId: string, weekStart: string) => `draft:${userId}:${weekStart}`;

export const sameCells = (a: Cell[], b: Cell[]) => JSON.stringify(a) === JSON.stringify(b);

export const readDraft = (userId: string, weekStart: string) => idb.get<WeekDraft>(draftKey(userId, weekStart));

export const listDrafts = async (userId: string) =>
  (await idb.list<WeekDraft>(`draft:${userId}:`)).sort((a, b) => a.editedAt - b.editedAt);

/** Read, change and write one week's draft; an empty draft is removed. */
function update(userId: string, weekStart: string, change: (d: WeekDraft) => void) {
  const key = draftKey(userId, weekStart);
  return serial(key, async () => {
    const draft = (await idb.get<WeekDraft>(key)) ?? { userId, weekStart, editedAt: Date.now(), projects: {} };
    change(draft);
    if (Object.keys(draft.projects).length) await idb.set(key, draft);
    else await idb.del(key);
    offlineChanged.emit();
    return draft;
  });
}

/** Keeps a project's cells; the first edit records the version they're based on. */
export const writeProject = (userId: string, weekStart: string, projectId: number, cells: Cell[], baseVersion: string) =>
  update(userId, weekStart, (d) => {
    const before = d.projects[projectId];
    d.projects[projectId] = { ...before, baseVersion: before?.baseVersion ?? baseVersion, cells };
    d.editedAt = Date.now();
  });

/** Discards a project's draft ("Use theirs"). */
export const dropProject = (userId: string, weekStart: string, projectId: number) =>
  update(userId, weekStart, (d) => void delete d.projects[projectId]);

/** Bases a project's draft on the server's current version ("Keep mine"). */
export const rebaseProject = (userId: string, weekStart: string, projectId: number, baseVersion: string) =>
  update(userId, weekStart, (d) => {
    const p = d.projects[projectId];
    if (p) d.projects[projectId] = { cells: p.cells, baseVersion };
  });

// Per-week sync state, for the save indicator.
const states = new Map<string, WeekSync>();
const stateFeed = feed();
const IDLE: WeekSync = { kind: 'idle' };
export const weekSync = {
  subscribe: stateFeed.subscribe,
  get: (weekStart: string) => states.get(weekStart) ?? IDLE,
};
function setState(weekStart: string, s: WeekSync) {
  states.set(weekStart, s);
  stateFeed.emit();
}

/** Forgets every week's sync state (sign out). */
export function resetWeekSync() {
  states.clear();
  stateFeed.emit();
}

/** Shows a week's draft conflicts without sending anything (e.g. on opening the week). */
export function markConflicts(weekStart: string) {
  setState(weekStart, { kind: 'conflict' });
}

const inflight = new Map<string, Promise<WeekSync>>();
const again = new Set<string>();

/** Sends a week's drafts. One request per week at a time; a call during a request runs once more after it. */
export function syncWeek(qc: QueryClient, userId: string, weekStart: string): Promise<WeekSync> {
  const key = draftKey(userId, weekStart);
  const running = inflight.get(key);
  if (running) {
    again.add(key);
    return running;
  }
  const run = (async () => {
    let result: WeekSync;
    do {
      again.delete(key);
      result = await syncOnce(qc, userId, weekStart);
    } while (again.has(key) && result.kind !== 'offline');
    return result;
  })().finally(() => inflight.delete(key));
  inflight.set(key, run);
  return run;
}

async function syncOnce(qc: QueryClient, userId: string, weekStart: string): Promise<WeekSync> {
  const draft = await serial(draftKey(userId, weekStart), () => readDraft(userId, weekStart));
  const projects = Object.entries(draft?.projects ?? {});
  const hasConflicts = projects.some(([, p]) => p.conflict);
  const sent = projects
    .filter(([, p]) => !p.conflict)
    .map(([id, p]) => ({ projectId: Number(id), baseVersion: p.baseVersion, cells: p.cells }));

  if (!sent.length) {
    const s: WeekSync = hasConflicts ? { kind: 'conflict' } : weekSync.get(weekStart).kind === 'saved' ? weekSync.get(weekStart) : IDLE;
    setState(weekStart, s);
    return s;
  }

  setState(weekStart, { kind: 'saving' });
  let view: WeekView;
  try {
    view = await api<WeekView>(`/weeks/${weekStart}/timesheets`, { method: 'PUT', body: { timesheets: sent } });
  } catch (e) {
    if (e instanceof ApiError && e.kind === 'offline') {
      setState(weekStart, { kind: 'offline' });
      return weekSync.get(weekStart);
    }
    const parked = e instanceof ApiError && e.kind === 'conflict' ? sent.filter((s) => e.conflicts.some((c) => c.projectId === s.projectId)) : [];
    if (e instanceof ApiError && parked.length) {
      // Nothing was saved. Park the conflicting projects, fetch theirs, and send the rest.
      await update(userId, weekStart, (d) => {
        for (const c of e.conflicts) if (d.projects[c.projectId]) d.projects[c.projectId]!.conflict = c.reason;
      });
      await qc.invalidateQueries({ queryKey: keys.week(weekStart) });
      return syncOnce(qc, userId, weekStart);
    }
    const s: WeekSync = { kind: 'error', message: e instanceof ApiError ? e.message : 'try again' };
    setState(weekStart, s);
    return s;
  }

  // Edits made during the request stay, now based on the version just saved.
  await update(userId, weekStart, (d) => {
    for (const s of sent) {
      const p = d.projects[s.projectId];
      if (!p || p.conflict) continue;
      if (sameCells(p.cells, s.cells)) delete d.projects[s.projectId];
      else p.baseVersion = view.projects.find((x) => x.projectId === s.projectId)?.version ?? p.baseVersion;
    }
  });
  qc.setQueryData(keys.week(weekStart), view);
  void qc.invalidateQueries({ queryKey: keys.home });
  void qc.invalidateQueries({ queryKey: ['timesheets'] });
  const s: WeekSync = hasConflicts ? { kind: 'conflict' } : { kind: 'saved', at: new Date() };
  setState(weekStart, s);
  return s;
}
