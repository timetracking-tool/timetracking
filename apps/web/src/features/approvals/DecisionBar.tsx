import { Button, Group, Paper } from '@mantine/core';
import { IconArrowBackUp, IconCheck, IconChevronRight } from '@tabler/icons-react';
import type { useDecision } from './useDecision';

interface Props {
  decision: ReturnType<typeof useDecision>;
  onReject: () => void;
  /** Pinned above the bottom tabs on phone. */
  sticky?: boolean;
}

/** Send back, Approve, Approve & next (NF-25). On phone, Approve & next replaces Approve. */
export function DecisionBar({ decision, onReject, sticky }: Props) {
  const busy = decision.approve.isPending || decision.approveNext.isPending;
  const buttons = (
    <Group justify={sticky ? 'stretch' : 'flex-end'} grow={sticky} gap="sm">
      <Button variant="default" color="red" leftSection={<IconArrowBackUp size={16} />} onClick={onReject} disabled={busy}>
        Send back
      </Button>
      {!sticky && (
        <Button
          variant="light"
          color="green"
          leftSection={<IconCheck size={16} />}
          onClick={() => decision.approve.mutate()}
          loading={decision.approve.isPending}
          disabled={busy}
        >
          Approve
        </Button>
      )}
      <Button
        color="green"
        rightSection={<IconChevronRight size={16} />}
        onClick={() => decision.approveNext.mutate()}
        loading={decision.approveNext.isPending}
        disabled={busy}
      >
        Approve & next
      </Button>
    </Group>
  );
  if (!sticky) return buttons;
  return (
    <Paper
      shadow="md"
      p="sm"
      style={{ position: 'sticky', bottom: 'calc(var(--app-shell-footer-offset, 0px) + 8px)', marginTop: 16, zIndex: 5 }}
    >
      {buttons}
    </Paper>
  );
}
