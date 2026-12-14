import { Anchor, Button, Card, Checkbox, Group, Paper, Stack, Table, Text, TextInput } from '@mantine/core';
import { IconLock, IconSearch } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { addDays, isValidWeekStart, ProjectWeek, weekView as weekViewSchema, WeekView } from '@timetrax/shared';
import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { StatusBadge } from '@/components/StatusBadge';
import { WeekSwitcher } from '@/components/WeekSwitcher';
import { api } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { fmtHours, fmtShort, fmtWeek, plural } from '@/lib/format';
import { useIsPhone } from '@/lib/responsive';
import { useMe } from '@/lib/session';
import { isEditable, projectTotal } from '../model/grid';
import { TimeSwitch } from './WeekPage';

/** F16 default: the last picks are remembered in this browser only. */
const picksKey = (userId: string) => `timetrax.lastPicks.${userId}`;
const loadPicks = (userId: string): number[] => {
  try {
    return JSON.parse(localStorage.getItem(picksKey(userId)) ?? '[]') as number[];
  } catch {
    return [];
  }
};

/** Why a project was ticked for the person, shown under its name. */
function hint(p: ProjectWeek, lastPicks: number[], weekStart: string): string {
  if (p.status.status === 'rejected') return 'Sent back: needs a fix';
  if (projectTotal(p.cells) > 0) return `${fmtHours(projectTotal(p.cells))} h this week`;
  if (p.lastWeekHours > 0) return `${fmtHours(p.lastWeekHours)} h last week`;
  if (lastPicks.includes(p.projectId)) return 'Picked last time';
  if (p.assignmentEnds && p.assignmentEnds <= addDays(weekStart, 13)) return `Ends ${fmtShort(p.assignmentEnds)}`;
  return '';
}

/** C7: step 1 of 2. Nothing is written here; headers are created only when hours are typed on C8. */
export function ChooseProjectsPage() {
  const { weekStart = '' } = useParams();
  const query = useQuery({
    queryKey: keys.week(weekStart),
    queryFn: () => api<WeekView>(`/weeks/${weekStart}`, { schema: weekViewSchema }),
    enabled: isValidWeekStart(weekStart),
  });
  if (!isValidWeekStart(weekStart)) return <Navigate to="/time" replace />;
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  return <Chooser key={weekStart} view={query.data} />;
}

function Chooser({ view }: { view: WeekView }) {
  const me = useMe();
  const phone = useIsPhone();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const lastPicks = useMemo(() => loadPicks(me.userId), [me.userId]);
  const tickable = view.projects.filter(isEditable);
  const locked = view.projects.filter((p) => !isEditable(p));
  const [picked, setPicked] = useState<string[]>(() =>
    tickable
      .filter((p) => p.status.status === 'rejected' || projectTotal(p.cells) > 0 || p.lastWeekHours > 0 || lastPicks.includes(p.projectId))
      .map((p) => String(p.projectId)),
  );
  const [search, setSearch] = useState('');
  const day = params.get('day');

  const entryUrl = (ids: (string | number)[]) =>
    `/time/${view.weekStart}/entry?projects=${ids.join(',')}${day ? `&day=${day}` : ''}`;

  const header = (
    <>
      <PageHeader title="Choose projects" subtitle={`${fmtWeek(view.weekStart)} · step 1 of 2`} actions={!phone && <TimeSwitch value="week" />} />
      <Group justify="space-between" mt={-8}>
        <WeekSwitcher weekStart={view.weekStart} to={(w) => `/time/${w}/projects`} />
        {!phone && (
          <Anchor component={Link} to={`/time/${view.weekStart}`} size="sm">
            All projects in one grid
          </Anchor>
        )}
      </Group>
    </>
  );

  if (!view.projects.length) {
    return (
      <Stack>
        {header}
        <EmptyState title="You're not assigned to any projects this week.">Your admin adds you to projects.</EmptyState>
      </Stack>
    );
  }
  if (!tickable.length) {
    return (
      <Stack>
        {header}
        <EmptyState
          title="Everything for this week is submitted."
          action={
            <Button variant="default" component={Link} to={`/time/${view.weekStart}`}>
              View the week
            </Button>
          }
        >
          Pick another week to enter hours.
        </EmptyState>
      </Stack>
    );
  }
  // One project: skip straight to entering hours.
  if (tickable.length === 1) return <Navigate to={entryUrl([tickable[0]!.projectId])} replace />;

  const q = search.trim().toLowerCase();
  const shown = tickable.filter((p) => !q || `${p.customerName} ${p.projectName}`.toLowerCase().includes(q));
  const go = () => {
    localStorage.setItem(picksKey(me.userId), JSON.stringify(picked.map(Number)));
    navigate(entryUrl(picked));
  };
  const button = (
    <Button onClick={go} disabled={!picked.length} size={phone ? 'md' : 'sm'} fullWidth={phone}>
      {picked.length ? `Enter hours for ${plural(picked.length, 'project')}` : 'Tick at least one project'}
    </Button>
  );

  return (
    <Stack pb={phone ? 90 : 0}>
      {header}
      <Text size="sm" c="dimmed">
        Tick every project you worked on this week. You enter their hours together on the next screen.
      </Text>
      <Group justify="space-between">
        {(tickable.length > 6 || !phone) && (
          <TextInput leftSection={<IconSearch size={16} />} placeholder="Find a project or customer" value={search} onChange={(e) => setSearch(e.currentTarget.value)} w={phone ? '100%' : 320} />
        )}
        <Group gap="xs">
          <Anchor component="button" size="sm" onClick={() => setPicked(tickable.map((p) => String(p.projectId)))}>
            Select all
          </Anchor>
          <Anchor component="button" size="sm" onClick={() => setPicked([])}>
            Clear
          </Anchor>
        </Group>
      </Group>

      <Checkbox.Group value={picked} onChange={setPicked}>
        {phone ? (
          <Card padding="xs">
            <Text size="xs" fw={700} c="dimmed" tt="uppercase" px="xs" py={4}>
              Your active projects · {tickable.length}
            </Text>
            {shown.map((p) => (
              <Checkbox
                key={p.projectId}
                value={String(p.projectId)}
                p="sm"
                label={`${p.customerName} · ${p.projectName}`}
                description={[p.status.status === 'notStarted' ? 'Not started' : p.status.status === 'draft' ? 'Draft' : 'Rejected', hint(p, lastPicks, view.weekStart)].filter(Boolean).join(' · ')}
                styles={{ body: { minHeight: 44, alignItems: 'center' } }}
              />
            ))}
          </Card>
        ) : (
          <Card padding={0}>
            <Table verticalSpacing="sm" highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th w={60}>Pick</Table.Th>
                  <Table.Th>Project</Table.Th>
                  <Table.Th>This week</Table.Th>
                  <Table.Th ta="right">Last week</Table.Th>
                  <Table.Th>Tasks</Table.Th>
                  <Table.Th>Goes to</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {shown.map((p) => (
                  <Table.Tr key={p.projectId}>
                    <Table.Td>
                      <Checkbox value={String(p.projectId)} aria-label={`${p.customerName} · ${p.projectName}`} />
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm" fw={500}>
                        {p.customerName} · {p.projectName}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {hint(p, lastPicks, view.weekStart)}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Group gap={6}>
                        <StatusBadge status={p.status} size="sm" />
                        {projectTotal(p.cells) > 0 && <Text size="sm" className="num">{fmtHours(projectTotal(p.cells))} h</Text>}
                      </Group>
                    </Table.Td>
                    <Table.Td ta="right" className="num">
                      {p.lastWeekHours ? `${fmtHours(p.lastWeekHours)} h` : '–'}
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">
                        {p.tasks.filter((t) => !t.isLeave).length} + leave
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">{p.route.map((r) => r.name).join(', ') || '—'}</Text>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Card>
        )}
      </Checkbox.Group>

      {locked.length > 0 && (
        <Card padding="sm">
          <Text size="xs" fw={700} c="dimmed" tt="uppercase" mb={4}>
            Already submitted · {locked.length}
          </Text>
          {locked.map((p) => (
            <Group key={p.projectId} gap="xs" py={4}>
              <IconLock size={14} color="var(--tt-muted)" />
              <Text size="sm">
                {p.customerName} · {fmtHours(projectTotal(p.cells))} h
              </Text>
              <StatusBadge status={p.status} size="sm" />
            </Group>
          ))}
        </Card>
      )}
      <Text size="xs" c="dimmed">
        Ticked for you: hours this week or last week, weeks sent back, or picked last time.
      </Text>

      {phone ? (
        <Paper withBorder radius={0} p="md" pos="fixed" left={0} right={0} bottom="calc(64px + env(safe-area-inset-bottom))" style={{ zIndex: 100 }}>
          <Text size="xs" c="dimmed" mb={6}>
            {picked.length} of {tickable.length} selected
          </Text>
          {button}
        </Paper>
      ) : (
        <Group justify="space-between">
          <Text size="sm" c="dimmed">
            {picked.length} of {tickable.length} projects selected
          </Text>
          <Group>
            {button}
          </Group>
        </Group>
      )}
    </Stack>
  );
}
