import { Group, Stack, Text, ThemeIcon, UnstyledButton } from '@mantine/core';
import { IconArrowBackUp, IconChevronRight, IconCircleCheck, IconClockExclamation } from '@tabler/icons-react';
import type { AttentionItem } from '@timetrax/shared';
import { Link } from 'react-router-dom';

const ICONS: Record<AttentionItem['kind'], { Icon: typeof IconArrowBackUp; color: string }> = {
  rejected: { Icon: IconArrowBackUp, color: 'red' },
  overdue: { Icon: IconClockExclamation, color: 'orange' },
  approvals: { Icon: IconCircleCheck, color: 'trax' },
};

/** Rejected and overdue weeks, and approvals waiting; each row links to where it's fixed. */
export function AttentionList({ items }: { items: AttentionItem[] }) {
  if (!items.length)
    return (
      <Text size="sm" c="dimmed">
        Nothing pending.
      </Text>
    );
  return (
    <Stack gap={4}>
      {items.map((a, i) => {
        const { Icon, color } = ICONS[a.kind];
        return (
          <UnstyledButton key={i} component={Link} to={a.link} py={8} style={{ borderRadius: 8 }}>
            <Group wrap="nowrap" gap="sm">
              <ThemeIcon variant="light" color={color} radius="xl">
                <Icon size={16} />
              </ThemeIcon>
              <Text size="sm" style={{ flex: 1 }}>
                {a.text}
              </Text>
              <IconChevronRight size={16} color="var(--tt-muted)" />
            </Group>
          </UnstyledButton>
        );
      })}
    </Stack>
  );
}
