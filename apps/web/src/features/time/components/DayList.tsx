import { Alert, Anchor, Card, Group, Stack, Text, UnstyledButton } from '@mantine/core';
import { IconChevronRight, IconLock } from '@tabler/icons-react';
import type { ProjectWeek } from '@timetrax/shared';
import { Link } from 'react-router-dom';
import { StatusBadge } from '@/components/StatusBadge';
import { fmtHours } from '@/lib/format';
import { cellTotal, dayTotal, isEditable } from '../model/grid';
import type { EntryTarget } from './EntryEditor';

/** C2: the day's entries per project, each with its description in view (NF-42). */
export function DayList({ projects, date, weekStart, onOpen }: { projects: ProjectWeek[]; date: string; weekStart: string; onOpen: (t: EntryTarget) => void }) {
  const withHours = projects.filter((p) => p.cells.some((c) => c.date === date) || p.status.status === 'rejected');
  if (!withHours.length) {
    return (
      <Text c="dimmed" ta="center" py="xl" size="sm">
        No time on this day yet. Tap <b>Add time</b> to log some.
      </Text>
    );
  }
  return (
    <Stack gap="sm">
      {withHours.map((p) => {
        const editable = isEditable(p);
        const cells = p.cells
          .filter((c) => c.date === date)
          .sort((a, b) => p.tasks.findIndex((t) => t.taskId === a.taskId) - p.tasks.findIndex((t) => t.taskId === b.taskId));
        return (
          <Card key={p.projectId} padding="sm">
            <Group justify="space-between" mb={4} wrap="nowrap">
              <Group gap={6} wrap="nowrap" style={{ minWidth: 0 }}>
                <Text fw={600} size="sm" truncate>
                  {p.customerName} · {p.projectName}
                </Text>
                {!editable && <IconLock size={14} color="var(--tt-muted)" aria-label="Locked" />}
              </Group>
              <StatusBadge status={p.status} size="sm" />
            </Group>
            {p.status.status === 'rejected' && p.rejectComments && (
              <Alert color="red" variant="light" p="xs" mb="xs">
                <Text size="sm">Sent back: {p.rejectComments}</Text>
              </Alert>
            )}
            <Stack gap={0}>
              {cells.map((c) => {
                const task = p.tasks.find((t) => t.taskId === c.taskId);
                const desc = c.billableDescription || c.nonBillableDescription;
                return (
                  <UnstyledButton
                    key={c.taskId}
                    onClick={() => onOpen({ projectId: p.projectId, taskId: c.taskId, date })}
                    py={8}
                    style={{ borderTop: '1px solid var(--tt-border)', minHeight: 44 }}
                  >
                    <Group justify="space-between" wrap="nowrap">
                      <Text size="sm" fw={500}>
                        {task?.name}
                      </Text>
                      <Group gap={6} wrap="nowrap">
                        <Text fw={600} className="num">
                          {fmtHours(cellTotal(c))}
                        </Text>
                        {c.nonBillable > 0 && !task?.isLeave && (
                          <Text size="xs" c="orange.8" title="Includes non-billable hours">
                            ●
                          </Text>
                        )}
                        <IconChevronRight size={16} color="var(--tt-muted)" />
                      </Group>
                    </Group>
                    {task?.isLeave ? null : desc ? (
                      <Text size="sm" c="dimmed" lineClamp={1}>
                        {desc}
                      </Text>
                    ) : (
                      editable && (
                        <Text size="sm" c="trax.7">
                          Add a description
                        </Text>
                      )
                    )}
                  </UnstyledButton>
                );
              })}
            </Stack>
            {!editable && (
              <Anchor component={Link} to={`/time/${weekStart}/${p.projectId}`} size="xs" mt={4}>
                View details
              </Anchor>
            )}
          </Card>
        );
      })}
      <Text size="xs" c="dimmed" ta="right">
        Day total {fmtHours(projects.reduce((s, p) => s + dayTotal(p.cells, date), 0))} h
      </Text>
    </Stack>
  );
}

/** Desktop side panel: the focused project's descriptions this week, with gaps to fill (NF-42). */
export function DescriptionsPanel({ project, days, onOpen }: { project: ProjectWeek; days: string[]; onOpen: (t: EntryTarget) => void }) {
  const entries = days.flatMap((d) =>
    project.cells
      .filter((c) => c.date === d)
      .map((c) => ({ c, task: project.tasks.find((t) => t.taskId === c.taskId)! }))
      .filter(({ task }) => task && !task.isLeave),
  );
  return (
    <Card>
      <Text fw={600} mb={4}>
        Descriptions this week
      </Text>
      <Text size="xs" c="dimmed" mb="sm">
        {project.customerName} · {project.projectName}
      </Text>
      {!entries.length && (
        <Text size="sm" c="dimmed">
          No hours yet.
        </Text>
      )}
      <Stack gap="xs">
        {entries.map(({ c, task }) => (
          <UnstyledButton key={`${c.taskId}:${c.date}`} onClick={() => onOpen({ projectId: project.projectId, taskId: c.taskId, date: c.date })}>
            <Text size="xs" c="dimmed">
              {new Date(`${c.date}T00:00:00Z`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', timeZone: 'UTC' })} · {task.name} · {fmtHours(cellTotal(c))} h
            </Text>
            {c.billableDescription || c.nonBillableDescription ? (
              <Text size="sm" lineClamp={2}>
                {c.billableDescription || c.nonBillableDescription}
              </Text>
            ) : (
              <Text size="sm" c={isEditable(project) ? 'trax.7' : 'dimmed'}>
                {isEditable(project) ? 'Add a description' : 'No description'}
              </Text>
            )}
          </UnstyledButton>
        ))}
      </Stack>
    </Card>
  );
}
