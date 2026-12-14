import { ActionIcon, Button, Group, Paper, Text, Tooltip } from '@mantine/core';
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { addDays, todayIso, weekStartOf } from '@timetrax/shared';
import { Link } from 'react-router-dom';
import { fmtRange } from '@/lib/format';
import { isoWeekNumber } from '@timetrax/shared';

/** Previous / next week and "This week"; each is a URL change, so nothing is lost (autosave). */
export function WeekSwitcher({ weekStart, to }: { weekStart: string; to: (weekStart: string) => string }) {
  const thisWeek = weekStartOf(todayIso());
  return (
    <Group gap="xs" wrap="nowrap">
      <Paper withBorder radius="md" px={4} h={40} style={{ display: 'flex', alignItems: 'center' }}>
        <Tooltip label="Previous week">
          <ActionIcon component={Link} to={to(addDays(weekStart, -7))} variant="subtle" color="gray" aria-label="Previous week">
            <IconChevronLeft size={18} />
          </ActionIcon>
        </Tooltip>
        <Text fw={600} size="sm" px="xs" style={{ whiteSpace: 'nowrap' }}>
          Week {isoWeekNumber(weekStart)} · {fmtRange(weekStart)}
        </Text>
        <Tooltip label="Next week">
          <ActionIcon component={Link} to={to(addDays(weekStart, 7))} variant="subtle" color="gray" aria-label="Next week">
            <IconChevronRight size={18} />
          </ActionIcon>
        </Tooltip>
      </Paper>
      {weekStart !== thisWeek && (
        <Button component={Link} to={to(thisWeek)} variant="default" size="sm">
          This week
        </Button>
      )}
    </Group>
  );
}
