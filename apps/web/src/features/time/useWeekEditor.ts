import { notifications } from '@mantine/notifications';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { addDays, Cell, ProjectWeek, SaveConflict, WeekView, weekView as weekViewSchema } from '@timetrax/shared';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { SaveState } from '@/components/SaveIndicator';
import { api } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { dropProject, markConflicts, readDraft, rebaseProject, syncWeek, weekSync, writeProject } from '@/lib/offline/drafts';
import { useMe } from '@/lib/session';
import { CellValue, isEditable, overLimitDays, setCell as setCellFn } from './model/grid';

const AUTOSAVE_MS = 1500;

export const fetchWeek = (weekStart: string) => api<WeekView>(`/weeks/${weekStart}`, { schema: weekViewSchema });

export type Conflicts = Record<number, SaveConflict['reason']>;

/**
 * Local edits on top of the server week (frontend-design §7.6, NF-04).
 * Every edit goes to the device first (lib/offline/drafts), then syncs after a pause or when back online.
 * Only Draft and Rejected weeks accept edits. Mount with key={weekStart}.
 */
export function useWeekEditor(weekStart: string) {
  const qc = useQueryClient();
  const { userId } = useMe();
  const query = useQuery({ queryKey: keys.week(weekStart), queryFn: () => fetchWeek(weekStart) });
  const [drafts, setDrafts] = useState<Record<number, Cell[]>>({});
  const [conflicts, setConflicts] = useState<Conflicts>({});
  const [local, setLocal] = useState<SaveState | null>(null);
  // Edits wait for the device's draft: typing on the server's cells first would overwrite it.
  const [ready, setReady] = useState(false);
  const sync = useSyncExternalStore(weekSync.subscribe, () => weekSync.get(weekStart));
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const lastWrite = useRef<Promise<unknown>>(Promise.resolve());
  const edits = useRef(0);

  const view = useMemo<WeekView | undefined>(() => {
    if (!query.data) return undefined;
    return {
      ...query.data,
      projects: query.data.projects.map((p) => (drafts[p.projectId] && isEditable(p) ? { ...p, cells: drafts[p.projectId]! } : p)),
    };
  }, [query.data, drafts]);
  const viewRef = useRef(view);
  viewRef.current = view;

  /** Mirrors what's still on the device, unless the person typed meanwhile (that edit triggers another pass). */
  const reload = useCallback(async () => {
    const before = edits.current;
    const draft = await readDraft(userId, weekStart);
    if (edits.current !== before) return;
    const projects = Object.entries(draft?.projects ?? {});
    setDrafts(Object.fromEntries(projects.map(([id, p]) => [id, p.cells])));
    setConflicts(Object.fromEntries(projects.filter(([, p]) => p.conflict).map(([id, p]) => [id, p.conflict!])));
    return draft;
  }, [userId, weekStart]);

  // Opening the week picks up edits kept on this device.
  useEffect(() => {
    void reload().then((draft) => {
      setReady(true);
      const projects = Object.values(draft?.projects ?? {});
      if (projects.some((p) => p.conflict)) markConflicts(weekStart);
      if (projects.some((p) => !p.conflict) && navigator.onLine) void syncWeek(qc, userId, weekStart);
    });
  }, [qc, reload, userId, weekStart]);

  // Any sync of this week (here, on reconnect, from another screen) updates what's shown.
  useEffect(() => {
    if (sync.kind === 'saved' || sync.kind === 'conflict') void reload();
  }, [sync, reload]);

  // The weeks either side, for offline use (§7.9).
  useEffect(() => {
    if (!query.isSuccess || !navigator.onLine) return;
    for (const w of [addDays(weekStart, -7), addDays(weekStart, 7)]) {
      void qc.prefetchQuery({ queryKey: keys.week(w), queryFn: () => fetchWeek(w), staleTime: 60_000 });
    }
  }, [qc, query.isSuccess, weekStart]);

  /** Saves now. True when everything this week reached the server. */
  const flush = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current);
    timer.current = undefined;
    const current = viewRef.current;
    if (current && overLimitDays(current.projects, current.days).length) {
      setLocal({ kind: 'error', message: 'day total exceeds 24 h' });
      return false;
    }
    setLocal(null);
    await lastWrite.current;
    const r = await syncWeek(qc, userId, weekStart);
    return r.kind === 'saved' || r.kind === 'idle';
  }, [qc, userId, weekStart]);

  const schedule = useCallback(() => {
    clearTimeout(timer.current);
    setLocal({ kind: 'pending' });
    timer.current = setTimeout(() => void flush(), AUTOSAVE_MS);
  }, [flush]);

  const projectOf = (projectId: number): ProjectWeek | undefined =>
    query.data?.projects.find((p) => p.projectId === projectId);

  /** Replace a project's cells (used for copy and bulk fills). */
  const setProjectCells = useCallback(
    (projectId: number, update: (cells: Cell[]) => Cell[]) => {
      const project = projectOf(projectId);
      if (!project || !isEditable(project)) return;
      const cells = update(draftsRef.current[projectId] ?? project.cells);
      edits.current++;
      draftsRef.current = { ...draftsRef.current, [projectId]: cells };
      setDrafts(draftsRef.current);
      lastWrite.current = writeProject(userId, weekStart, projectId, cells, project.version);
      schedule();
    },
    [schedule, query.data, userId, weekStart],
  );

  const setCell = useCallback(
    (projectId: number, taskId: number, date: string, patch: Partial<CellValue>) =>
      setProjectCells(projectId, (cells) => setCellFn(cells, taskId, date, patch)),
    [setProjectCells],
  );

  /** Conflict choices (§7.4). */
  const resolve = {
    /** Save my hours over the current ones. */
    keepMine: async (projectId: number) => {
      const theirs = qc.getQueryData<WeekView>(keys.week(weekStart))?.projects.find((p) => p.projectId === projectId);
      if (!theirs) return;
      await rebaseProject(userId, weekStart, projectId, theirs.version);
      await reload();
      await syncWeek(qc, userId, weekStart);
    },
    /** Discard my hours for the project. */
    useTheirs: async (projectId: number) => {
      edits.current++;
      await dropProject(userId, weekStart, projectId);
      await reload();
      await syncWeek(qc, userId, weekStart);
    },
    /** The week was submitted meanwhile: take it back to Draft, then save mine. */
    recallAndKeepMine: async (projectId: number) => {
      const theirs = projectOf(projectId);
      if (!theirs?.timesheetId) return;
      await api(`/timesheets/${theirs.timesheetId}/recall`, { method: 'POST' });
      await qc.refetchQueries({ queryKey: keys.week(weekStart) });
      await resolve.keepMine(projectId);
    },
  };

  // Save on leaving the page; warn on closing the tab before the save went out.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (local?.kind === 'pending' && navigator.onLine) e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [local]);
  useEffect(
    () => () => {
      if (timer.current) void flush();
    },
    [flush],
  );

  const saveState: SaveState = local ?? sync;

  return {
    query,
    view,
    /** The device's draft has been read; render the editor only then. */
    ready,
    saveState,
    /** My unsaved cells per project. */
    drafts,
    conflicts,
    resolve,
    setCell,
    setProjectCells,
    flush,
  };
}

export type WeekEditor = ReturnType<typeof useWeekEditor>;

/** Submit needs every hour on the server first. */
export function notSavedYet() {
  notifications.show({
    color: 'orange',
    message: navigator.onLine ? 'Hours not saved yet. Check the week, then submit.' : "You're offline. Submit once you're back online.",
  });
}
