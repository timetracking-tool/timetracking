import { ActionIcon, Button, Group, Paper, Text, Tooltip } from '@mantine/core';
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { addDays, todayIso, weekStartOf } from '@timetrax/shared';
import { Link } from 'react-router-dom';
import { WeekLabel } from './WeekLabel';

/** Previous / next week and "This week"; each is a URL change, so nothing is lost (autosave). */
export function WeekSwitcher({ weekStart, to }: { weekStart: string; to: (weekStart: string) => string }) {
  const thisWeek = weekStartOf(todayIso());
  return (
    <Group gap="xs">
      <Paper withBorder radius="md" px={4} h={40} style={{ display: 'flex', alignItems: 'center' }}>
        <Tooltip label="Previous week">
          <ActionIcon component={Link} to={to(addDays(weekStart, -7))} variant="subtle" color="gray" aria-label="Previous week">
            <IconChevronLeft size={18} />
          </ActionIcon>
        </Tooltip>
        <Text size="sm" px="xs" style={{ whiteSpace: 'nowrap' }}>
          <WeekLabel weekStart={weekStart} />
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
