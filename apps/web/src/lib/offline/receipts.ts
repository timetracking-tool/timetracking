import type { QueryClient } from '@tanstack/react-query';
import type { ExpenseReceipt, ExpenseReport } from '@timetrax/shared';
import { api, ApiError } from '../api/client';
import { keys } from '../api/keys';
import { idb, offlineChanged } from './store';

/** Receipts added offline, uploaded when the connection returns (§7.9). */
export interface QueuedReceipt {
  id: string;
  userId: string;
  reportId: number;
  name: string;
  type: string;
  size: number;
  /** Bytes rather than a Blob: every browser can store them. */
  data: ArrayBuffer;
  queuedAt: number;
  /** The upload was refused (e.g. the report was submitted meanwhile). */
  error?: string;
}

const prefix = (userId: string) => `receipt:${userId}:`;

export async function queueReceipts(userId: string, reportId: number, files: File[]) {
  for (const f of files) {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const item: QueuedReceipt = { id, userId, reportId, name: f.name, type: f.type, size: f.size, data: await f.arrayBuffer(), queuedAt: Date.now() };
    await idb.set(prefix(userId) + id, item);
  }
  offlineChanged.emit();
}

export const listQueued = async (userId: string, reportId?: number) =>
  (await idb.list<QueuedReceipt>(prefix(userId)))
    .filter((r) => reportId === undefined || r.reportId === reportId)
    .sort((a, b) => a.queuedAt - b.queuedAt);

export async function removeQueued(userId: string, id: string) {
  await idb.del(prefix(userId) + id);
  offlineChanged.emit();
}

let running: Promise<void> | null = null;

/** Uploads queued receipts, one request per report. Stops at the first sign of being offline. */
export function syncReceipts(qc: QueryClient, userId: string): Promise<void> {
  running ??= (async () => {
    const queued = (await listQueued(userId)).filter((r) => !r.error);
    const reports = [...new Set(queued.map((r) => r.reportId))];
    for (const reportId of reports) {
      const items = queued.filter((r) => r.reportId === reportId);
      const form = new FormData();
      items.forEach((r) => form.append('files', new File([r.data], r.name, { type: r.type }), r.name));
      try {
        const list = await api<ExpenseReceipt[]>(`/expense-reports/${reportId}/receipts`, { method: 'POST', body: form });
        for (const r of items) await idb.del(prefix(userId) + r.id);
        qc.setQueryData<ExpenseReport>(keys.expense(reportId), (rep) => (rep ? { ...rep, receipts: list } : rep));
      } catch (e) {
        if (e instanceof ApiError && e.kind === 'offline') break;
        // Refused: keep the files so the person can see why, and stop retrying them.
        const message = e instanceof ApiError ? e.message : "Couldn't upload.";
        for (const r of items) await idb.set(prefix(userId) + r.id, { ...r, error: message });
      }
      offlineChanged.emit();
    }
  })().finally(() => {
    running = null;
  });
  return running;
}
