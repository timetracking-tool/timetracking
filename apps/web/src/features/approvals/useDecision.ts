import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { DecisionResult, DocType } from '@timetrax/shared';
import { useNavigate } from 'react-router-dom';
import { api } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';

/** Approve or reject one document, then go back to the inbox. */
export function useDecision(docType: DocType, id: number) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const path = `/approvals/${docType}s/${id}`;

  const done = (r: DecisionResult) => {
    void qc.invalidateQueries({ queryKey: ['approvals'] });
    void qc.invalidateQueries({ queryKey: keys.review(docType, id) });
    void qc.invalidateQueries({ queryKey: keys.me });
    void qc.invalidateQueries({ queryKey: keys.home });
    notifications.show({ color: r.status.status === 'rejected' ? 'red' : 'green', message: r.message });
    navigate('/approvals');
  };

  const approve = useMutation({ mutationFn: () => api<DecisionResult>(`${path}/approve`, { method: 'POST' }), onSuccess: done });
  const reject = useMutation({
    mutationFn: (reason: string) => api<DecisionResult>(`${path}/reject`, { method: 'POST', body: { reason } }),
    onSuccess: done,
  });
  return { approve, reject, error: approve.error ?? reject.error };
}
