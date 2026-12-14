import { Button, Group, Paper } from '@mantine/core';
import { IconArrowBackUp, IconCheck } from '@tabler/icons-react';

interface Props {
  onApprove: () => void;
  onReject: () => void;
  approving?: boolean;
  /** Pinned above the bottom tabs on phone. */
  sticky?: boolean;
}

export function DecisionBar({ onApprove, onReject, approving, sticky }: Props) {
  const buttons = (
    <Group justify={sticky ? 'stretch' : 'flex-end'} grow={sticky}>
      <Button variant="default" color="red" leftSection={<IconArrowBackUp size={16} />} onClick={onReject}>
        Send back
      </Button>
      <Button color="green" leftSection={<IconCheck size={16} />} onClick={onApprove} loading={approving}>
        Approve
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
