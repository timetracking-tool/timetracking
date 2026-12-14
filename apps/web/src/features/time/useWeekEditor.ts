import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Cell, ProjectWeek, WeekView, weekView as weekViewSchema } from '@timetrax/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SaveState } from '@/components/SaveIndicator';
import { api, ApiError } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { CellValue, isEditable, overLimitDays, setCell as setCellFn } from './model/grid';

const AUTOSAVE_MS = 1500;

export const fetchWeek = (weekStart: string) => api<WeekView>(`/weeks/${weekStart}`, { schema: weekViewSchema });

/**
 * Local edits on top of the server week, autosaved per project (frontend-design §7.6).
 * Only Draft and Rejected weeks accept edits. Mount with key={weekStart}.
 */
export function useWeekEditor(weekStart: string) {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: keys.week(weekStart), queryFn: () => fetchWeek(weekStart) });
  const [drafts, setDrafts] = useState<Record<number, Cell[]>>({});
  const [saveState, setSaveState] = useState<SaveState>({ kind: 'idle' });
  const draftsRef = useRef(drafts);
  const pending = useRef(new Set<number>());
  const timer = useRef<ReturnType<typeof setTimeout>>();
  draftsRef.current = drafts;

  const view = useMemo<WeekView | undefined>(() => {
    if (!query.data) return undefined;
    return {
      ...query.data,
      projects: query.data.projects.map((p) => (drafts[p.projectId] ? { ...p, cells: drafts[p.projectId]! } : p)),
    };
  }, [query.data, drafts]);
  const viewRef = useRef(view);
  viewRef.current = view;

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const ids = [...pending.current];
    const current = viewRef.current;
    if (!ids.length || !current) return;
    const over = overLimitDays(current.projects, current.days);
    if (over.length) {
      setSaveState({ kind: 'error', message: 'a day has more than 24 h' });
      return;
    }
    pending.current.clear();
    setSaveState({ kind: 'saving' });
    const sent = ids.map((projectId) => ({ projectId, cells: draftsRef.current[projectId] ?? [] }));
    try {
      const saved = await api<WeekView>(`/weeks/${weekStart}/timesheets`, { method: 'PUT', body: { timesheets: sent } });
      qc.setQueryData(keys.week(weekStart), saved);
      // Keep drafts edited after this request was sent; they save next.
      setDrafts((prev) => {
        const next = { ...prev };
        for (const s of sent) if (prev[s.projectId] === s.cells) delete next[s.projectId];
        return next;
      });
      setSaveState({ kind: 'saved', at: new Date() });
      void qc.invalidateQueries({ queryKey: keys.home });
      void qc.invalidateQueries({ queryKey: ['timesheets'] });
    } catch (e) {
      ids.forEach((id) => pending.current.add(id));
      setSaveState({ kind: 'error', message: e instanceof ApiError ? e.message : 'try again' });
    }
  }, [qc, weekStart]);

  const schedule = useCallback(() => {
    clearTimeout(timer.current);
    setSaveState({ kind: 'pending' });
    timer.current = setTimeout(() => void flush(), AUTOSAVE_MS);
  }, [flush]);

  const projectOf = (projectId: number): ProjectWeek | undefined =>
    viewRef.current?.projects.find((p) => p.projectId === projectId);

  /** Replace a project's cells (used for copy and bulk fills). */
  const setProjectCells = useCallback(
    (projectId: number, update: (cells: Cell[]) => Cell[]) => {
      const project = projectOf(projectId);
      if (!project || !isEditable(project)) return;
      setDrafts((prev) => ({ ...prev, [projectId]: update(prev[projectId] ?? project.cells) }));
      pending.current.add(projectId);
      schedule();
    },
    [schedule],
  );

  const setCell = useCallback(
    (projectId: number, taskId: number, date: string, patch: Partial<CellValue>) =>
      setProjectCells(projectId, (cells) => setCellFn(cells, taskId, date, patch)),
    [setProjectCells],
  );

  // Save on leaving the page; warn on closing the tab with unsaved edits.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (pending.current.size) e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      void flush();
    };
  }, [flush]);

  return {
    query,
    view,
    saveState,
    setCell,
    setProjectCells,
    flush,
    hasPending: () => pending.current.size > 0,
  };
}

export type WeekEditor = ReturnType<typeof useWeekEditor>;
