import { Button, Tooltip } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconArrowBackUp } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { api, errorText } from '@/lib/api/client';

interface Props<T> {
  /** POST endpoint, e.g. /timesheets/12/recall. */
  path: string;
  onRecalled: (result: T) => void;
}

/** NF-11: take a submitted item back to draft before the first approver acts. */
export function RecallButton<T>({ path, onRecalled }: Props<T>) {
  const recall = useMutation({
    mutationFn: () => api<T>(path, { method: 'POST' }),
    onSuccess: (r) => {
      notifications.show({ message: 'Recalled. You can edit it again.' });
      onRecalled(r);
    },
    onError: (e) => notifications.show({ color: 'red', message: errorText(e) }),
  });
  return (
    <Tooltip label="Available until the first approver acts">
      <Button variant="default" leftSection={<IconArrowBackUp size={16} />} onClick={() => recall.mutate()} loading={recall.isPending}>
        Recall
      </Button>
    </Tooltip>
  );
}
