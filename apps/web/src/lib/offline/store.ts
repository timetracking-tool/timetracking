import { clear, createStore, del, get, getMany, keys, set, type UseStore } from 'idb-keyval';

/**
 * IndexedDB for offline work (frontend-design §7.9): hour drafts, queued receipts and the read cache.
 * Cleared on sign out.
 */
let db: UseStore | undefined;
const store = () => (db ??= createStore('timetrax', 'offline'));

export const idb = {
  get: <T>(key: string) => get<T>(key, store()),
  set: (key: string, value: unknown) => set(key, value, store()),
  del: (key: string) => del(key, store()),
  /** Every value whose key starts with `prefix`. */
  async list<T>(prefix: string): Promise<T[]> {
    const all = (await keys(store())).filter((k): k is string => typeof k === 'string' && k.startsWith(prefix));
    return (await getMany<T>(all, store())).filter((v): v is Awaited<T> => v !== undefined) as T[];
  },
  clear: () => clear(store()),
};

/** Runs `fn` after every earlier call with the same key: reads and writes of one record never interleave. */
const chains = new Map<string, Promise<unknown>>();
export function serial<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const next = (chains.get(key) ?? Promise.resolve()).then(fn, fn);
  chains.set(
    key,
    next.catch(() => undefined),
  );
  return next;
}

/** A tiny change feed for useSyncExternalStore. */
export function feed() {
  const listeners = new Set<() => void>();
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    emit: () => listeners.forEach((l) => l()),
  };
}

/** Clears everything stored for offline use (sign out). */
export async function clearOffline() {
  await idb.clear();
  offlineChanged.emit();
}

/** Fires when anything waiting to sync was added or removed. */
export const offlineChanged = feed();
