import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { listDrafts, syncWeek } from './drafts';
import { listQueued, syncReceipts } from './receipts';
import { offlineChanged } from './store';

/** Sends everything waiting on this device: hour drafts oldest first, then receipts. */
export async function syncAll(qc: QueryClient, userId: string) {
  for (const d of await listDrafts(userId)) {
    const r = await syncWeek(qc, userId, d.weekStart);
    if (r.kind === 'offline') return;
  }
  await syncReceipts(qc, userId);
}

/** Syncs on sign-in, when the connection returns and when the app comes back to the foreground. */
export function useOfflineSync(userId: string | undefined) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!userId) return;
    const run = () => {
      if (navigator.onLine) void syncAll(qc, userId);
    };
    const onVisible = () => document.visibilityState === 'visible' && run();
    run();
    window.addEventListener('online', run);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', run);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [qc, userId]);
}

/** Changes and receipts not yet on the server. Conflicts count: they still need a decision. */
export async function unsyncedCount(userId: string) {
  const drafts = await listDrafts(userId);
  const projects = drafts.reduce((n, d) => n + Object.keys(d.projects).length, 0);
  return projects + (await listQueued(userId)).length;
}

export function useUnsyncedCount(userId: string | undefined) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    const refresh = () => void unsyncedCount(userId).then((n) => live && setCount(n));
    refresh();
    const off = offlineChanged.subscribe(refresh);
    return () => {
      live = false;
      off();
    };
  }, [userId]);
  return count;
}
