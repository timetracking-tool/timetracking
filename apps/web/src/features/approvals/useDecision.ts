import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { approvalItem, ApprovalItem, DecisionResult, DocType } from '@timetrax/shared';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { api } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';

/** The first pending item other than this one, in inbox order (NF-25 "Approve & next"). */
async function nextPending(docType: DocType, id: number): Promise<ApprovalItem | undefined> {
  const items = await api('/approvals?tab=pending', { schema: z.array(approvalItem) });
  return items.find((i) => !(i.docType === docType && i.id === id));
}

/** Approve or reject one document, then go back to the inbox or on to the next item. */
export function useDecision(docType: DocType, id: number) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const path = `/approvals/${docType}s/${id}`;

  const refresh = (r: DecisionResult) => {
    void qc.invalidateQueries({ queryKey: ['approvals'] });
    void qc.invalidateQueries({ queryKey: keys.review(docType, id) });
    void qc.invalidateQueries({ queryKey: keys.me });
    void qc.invalidateQueries({ queryKey: keys.home });
    notifications.show({ color: r.status.status === 'rejected' ? 'red' : 'green', message: r.message });
  };
  const done = (r: DecisionResult) => {
    refresh(r);
    navigate('/approvals');
  };

  const approve = useMutation({ mutationFn: () => api<DecisionResult>(`${path}/approve`, { method: 'POST' }), onSuccess: done });
  const approveNext = useMutation({
    mutationFn: async () => {
      const result = await api<DecisionResult>(`${path}/approve`, { method: 'POST' });
      return { result, next: await nextPending(docType, id).catch(() => undefined) };
    },
    onSuccess: ({ result, next }) => {
      refresh(result);
      if (next) navigate(`/approvals/${next.docType}s/${next.id}`);
      else {
        notifications.show({ message: 'Nothing else is waiting for you.' });
        navigate('/approvals');
      }
    },
  });
  const reject = useMutation({
    mutationFn: (reason: string) => api<DecisionResult>(`${path}/reject`, { method: 'POST', body: { reason } }),
    onSuccess: done,
  });
  return { approve, approveNext, reject, error: approve.error ?? approveNext.error ?? reject.error };
}
