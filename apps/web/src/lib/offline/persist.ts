import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { Query } from '@tanstack/react-query';
import { idb } from './store';

/** What the app shows offline: the person, Home, weeks, expenses and reference lists. Admin and approvals need a connection. */
const KEPT = new Set(['me', 'home', 'week', 'timesheets', 'timesheet', 'expenses', 'expense', 'reference', 'statusReports']);

export const shouldPersist = (q: Query) => q.state.status === 'success' && KEPT.has(String(q.queryKey[0]));

export const persister = createAsyncStoragePersister({
  key: 'query-cache',
  storage: {
    getItem: (key) => idb.get<string>(key).then((v) => v ?? null),
    setItem: (key, value) => idb.set(key, value),
    removeItem: (key) => idb.del(key),
  },
  throttleTime: 1000,
});

export const persistOptions = {
  persister,
  maxAge: 7 * 24 * 60 * 60 * 1000,
  // A new build may change response shapes: start from a clean cache.
  buster: __BUILD_ID__,
  dehydrateOptions: { shouldDehydrateQuery: shouldPersist },
};
