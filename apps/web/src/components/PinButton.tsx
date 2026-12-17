import { ActionIcon } from '@mantine/core';
import { IconPin, IconPinFilled } from '@tabler/icons-react';

export function PinButton({ name, pinned, onToggle }: { name: string; pinned: boolean; onToggle: () => void }) {
  return (
    <ActionIcon
      variant="subtle"
      color={pinned ? 'trax' : 'gray'}
      onClick={onToggle}
      aria-label={`${pinned ? 'Unpin' : 'Pin'} ${name}`}
      aria-pressed={pinned}
      title={pinned ? 'Unpin' : 'Pin to top'}
    >
      {pinned ? <IconPinFilled size={16} /> : <IconPin size={16} />}
    </ActionIcon>
  );
}
