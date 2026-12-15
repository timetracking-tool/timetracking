import { Badge, Group } from '@mantine/core';
import {
  IconArrowBackUp,
  IconCash,
  IconCircleCheck,
  IconCircleDashed,
  IconClockExclamation,
  IconPencil,
  IconRoute,
  IconSend,
} from '@tabler/icons-react';
import type { DocStatus, StatusInfo } from '@timetrax/shared';

const STYLE: Record<DocStatus, { label: string; color: string; Icon: typeof IconPencil; variant?: string }> = {
  notStarted: { label: 'Not started', color: 'gray', Icon: IconCircleDashed, variant: 'outline' },
  draft: { label: 'Draft', color: 'gray', Icon: IconPencil },
  submitted: { label: 'Submitted', color: 'blue', Icon: IconSend },
  inApproval: { label: 'In approval', color: 'grape', Icon: IconRoute },
  approved: { label: 'Approved', color: 'green', Icon: IconCircleCheck },
  rejected: { label: 'Rejected', color: 'red', Icon: IconArrowBackUp },
};

const FULL_LABEL = { root: { flexShrink: 0, minWidth: 'max-content' }, label: { overflow: 'visible' } } as const;

/** Status is always icon + label + colour (frontend-design §6.2). "Draft" is legacy "New" (10). */
export function StatusBadge({ status, size = 'md' }: { status: StatusInfo | DocStatus; size?: 'sm' | 'md' }) {
  const info = typeof status === 'string' ? null : status;
  const key = info ? info.status : (status as DocStatus);
  const s = STYLE[key];
  let label = s.label;
  if (key === 'inApproval' && info?.step) label = `In approval · step ${info.step} of ${info.steps}`;
  const iconSize = size === 'sm' ? 12 : 14;
  return (
    // Never truncated: in tight table columns the badge keeps its full label.
    <Group gap={4} wrap="nowrap" display="inline-flex" style={{ flexShrink: 0 }}>
      <Badge
        size={size}
        color={s.color}
        variant={s.variant ?? 'light'}
        leftSection={<s.Icon size={iconSize} stroke={2.2} aria-hidden />}
        tt="none"
        fw={600}
        styles={FULL_LABEL}
      >
        {label}
      </Badge>
      {info?.paid && (
        <Badge size={size} color="teal" leftSection={<IconCash size={iconSize} aria-hidden />} tt="none" fw={600} styles={FULL_LABEL}>
          Paid
        </Badge>
      )}
    </Group>
  );
}

export function OverdueBadge() {
  return (
    <Badge color="orange" leftSection={<IconClockExclamation size={14} aria-hidden />} tt="none" fw={600}>
      Overdue
    </Badge>
  );
}
