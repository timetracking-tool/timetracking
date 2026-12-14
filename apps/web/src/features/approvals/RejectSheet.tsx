import { Button, Chip, Group, Stack, Text, Textarea } from '@mantine/core';
import { useEffect, useState } from 'react';
import { ResponsiveSheet } from '@/components/ResponsiveSheet';

const PRESETS = ['Hours look wrong', 'Wrong project or task', 'Missing descriptions', 'Missing receipts', 'Amounts need checking'];

interface Props {
  opened: boolean;
  onClose: () => void;
  onReject: (reason: string) => void;
  loading?: boolean;
  who: string;
}

/** F2/F3 send-back: a reason is required so the person knows what to fix. */
export function RejectSheet({ opened, onClose, onReject, loading, who }: Props) {
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (opened) setReason('');
  }, [opened]);
  const valid = reason.trim().length > 0;

  return (
    <ResponsiveSheet opened={opened} onClose={onClose} title={`Send back to ${who}`} size="md">
      <Stack>
        <Group gap="xs">
          {PRESETS.map((p) => (
            <Chip key={p} checked={false} size="sm" onClick={() => setReason((r) => (r.trim() ? `${r.trim()} ${p}.` : `${p}.`))}>
              {p}
            </Chip>
          ))}
        </Group>
        <Textarea
          label="Reason"
          description="They see this on their home page and on the timesheet or report."
          value={reason}
          onChange={(e) => setReason(e.currentTarget.value)}
          maxLength={1000}
          autosize
          minRows={3}
          data-autofocus
        />
        <Text size="xs" c="dimmed" ta="right">
          {reason.length}/1000
        </Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button color="red" disabled={!valid} loading={loading} onClick={() => onReject(reason.trim())}>
            Send back
          </Button>
        </Group>
      </Stack>
    </ResponsiveSheet>
  );
}
