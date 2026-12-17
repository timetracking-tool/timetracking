import {
  ActionIcon,
  Anchor,
  Button,
  Card,
  Checkbox,
  Group,
  Paper,
  Select,
  Stack,
  Table,
  Text,
  TextInput,
  UnstyledButton,
} from '@mantine/core';
import { useLocalStorage } from '@mantine/hooks';
import {
  IconArrowDown,
  IconArrowsSort,
  IconArrowUp,
  IconLock,
  IconPin,
  IconPinFilled,
  IconSearch,
  IconSelector,
} from '@tabler/icons-react';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addDays,
  isValidWeekStart,
  Me,
  ProjectWeek,
  weekView as weekViewSchema,
  WeekView,
} from '@timetrax/shared';
import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { StatusBadge } from '@/components/StatusBadge';
import { WeekSwitcher } from '@/components/WeekSwitcher';
import { WeekLabel } from '@/components/WeekLabel';
import { api } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { fmtHours, fmtDate } from '@/lib/format';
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
  if (p.status.status === 'rejected') return 'Rejected';
  if (projectTotal(p.cells) > 0) return `${fmtHours(projectTotal(p.cells))} h this week`;
  if (p.lastWeekHours > 0) return `${fmtHours(p.lastWeekHours)} h last week`;
  if (lastPicks.includes(p.projectId)) return 'Selected last time';
  if (p.assignmentEnds && p.assignmentEnds <= addDays(weekStart, 13))
    return `Ends ${fmtDate(p.assignmentEnds)}`;
  return '';
}

type SortKey = 'suggested' | 'project' | 'thisWeek' | 'lastWeek';
interface Sort {
  key: SortKey;
  /** 1 = natural order (A–Z, most hours first), -1 = reversed. */
  dir: 1 | -1;
}

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'suggested', label: 'Suggested' },
  { value: 'project', label: 'Project A–Z' },
  { value: 'thisWeek', label: 'Hours this week' },
  { value: 'lastWeek', label: 'Hours last week' },
];

const nameOf = (p: ProjectWeek) => `${p.customerName} · ${p.projectName}`;

/**
 * Pinned projects always come first, whatever the sort. Suggested: rejected first, then hours
 * this week, hours last week, last picks; ties by name.
 */
function sortProjects(
  list: ProjectWeek[],
  sort: Sort,
  lastPicks: number[],
  pinned: number[],
): ProjectWeek[] {
  const pin = (p: ProjectWeek) => (pinned.includes(p.projectId) ? 1 : 0);
  const byName = (a: ProjectWeek, b: ProjectWeek) => nameOf(a).localeCompare(nameOf(b));
  const score = (p: ProjectWeek) =>
    (p.status.status === 'rejected' ? 1e6 : 0) +
    projectTotal(p.cells) * 1e3 +
    p.lastWeekHours +
    (lastPicks.includes(p.projectId) ? 0.5 : 0);
  const compare: Record<SortKey, (a: ProjectWeek, b: ProjectWeek) => number> = {
    suggested: (a, b) => score(b) - score(a),
    project: byName,
    thisWeek: (a, b) => projectTotal(b.cells) - projectTotal(a.cells),
    lastWeek: (a, b) => b.lastWeekHours - a.lastWeekHours,
  };
  return [...list].sort(
    (a, b) => pin(b) - pin(a) || sort.dir * compare[sort.key](a, b) || byName(a, b),
  );
}

/** Pin or unpin a project for the signed-in person; the list updates at once. */
function usePinProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ projectId, pin }: { projectId: number; pin: boolean }) =>
      api<number[]>(`/me/favourite-projects/${projectId}`, { method: pin ? 'PUT' : 'DELETE' }),
    onMutate: ({ projectId, pin }) => {
      const before = qc.getQueryData<Me>(keys.me);
      qc.setQueryData<Me>(
        keys.me,
        (m) =>
          m && {
            ...m,
            favouriteProjects: pin
              ? [...m.favouriteProjects.filter((id) => id !== projectId), projectId]
              : m.favouriteProjects.filter((id) => id !== projectId),
          },
      );
      return { before };
    },
    onSuccess: (list) =>
      qc.setQueryData<Me>(keys.me, (m) => m && { ...m, favouriteProjects: list }),
    onError: (_e, _v, ctx) => {
      if (ctx?.before) qc.setQueryData(keys.me, ctx.before);
      notifications.show({ color: 'red', message: "The pin wasn't saved. Try again." });
    },
  });
}

function PinButton({
  project,
  pinned,
  onToggle,
}: {
  project: ProjectWeek;
  pinned: boolean;
  onToggle: () => void;
}) {
  const label = `${pinned ? 'Unpin' : 'Pin'} ${project.customerName} · ${project.projectName}`;
  return (
    <ActionIcon
      variant="subtle"
      color={pinned ? 'trax' : 'gray'}
      onClick={onToggle}
      aria-label={label}
      aria-pressed={pinned}
      title={pinned ? 'Unpin' : 'Pin to top'}
    >
      {pinned ? <IconPinFilled size={16} /> : <IconPin size={16} />}
    </ActionIcon>
  );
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
  const pinned = me.favouriteProjects;
  const pinMutation = usePinProject();
  const togglePin = (p: ProjectWeek) =>
    pinMutation.mutate({ projectId: p.projectId, pin: !pinned.includes(p.projectId) });
  const tickable = view.projects.filter(isEditable);
  const locked = view.projects.filter((p) => !isEditable(p));
  const [picked, setPicked] = useState<string[]>(() =>
    tickable
      .filter(
        (p) =>
          p.status.status === 'rejected' ||
          projectTotal(p.cells) > 0 ||
          p.lastWeekHours > 0 ||
          lastPicks.includes(p.projectId),
      )
      .map((p) => String(p.projectId)),
  );
  const [search, setSearch] = useState('');
  const [sort, setSort] = useLocalStorage<Sort>({
    key: 'timetrax.projectSort',
    defaultValue: { key: 'suggested', dir: 1 },
    getInitialValueInEffect: false,
  });
  // A column header: first click sorts by it, the next one reverses.
  const sortBy = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 }));
  const day = params.get('day');

  const entryUrl = (ids: (string | number)[]) =>
    `/time/${view.weekStart}/entry?projects=${ids.join(',')}${day ? `&day=${day}` : ''}`;

  const header = (
    <>
      <PageHeader
        title="Choose projects"
        subtitle={
          <>
            <WeekLabel weekStart={view.weekStart} /> · Step 1 of 2
          </>
        }
        actions={!phone && <TimeSwitch value="week" />}
      />
      <Group justify="space-between" mt={-8}>
        <WeekSwitcher weekStart={view.weekStart} to={(w) => `/time/${w}/projects`} />
        {!phone && (
          <Anchor component={Link} to={`/time/${view.weekStart}`} size="sm">
            All projects
          </Anchor>
        )}
      </Group>
    </>
  );

  if (!view.projects.length) {
    return (
      <Stack>
        {header}
        <EmptyState title="No projects assigned for this week." />
      </Stack>
    );
  }
  if (!tickable.length) {
    return (
      <Stack>
        {header}
        <EmptyState
          title="All timesheets for this week are submitted."
          action={
            <Button variant="default" component={Link} to={`/time/${view.weekStart}`}>
              View week
            </Button>
          }
        />
      </Stack>
    );
  }
  // One project: skip straight to entering hours.
  if (tickable.length === 1) return <Navigate to={entryUrl([tickable[0]!.projectId])} replace />;

  const q = search.trim().toLowerCase();
  const shown = sortProjects(
    tickable.filter((p) => !q || `${p.customerName} ${p.projectName}`.toLowerCase().includes(q)),
    sort,
    lastPicks,
    pinned,
  );
  const sortHeader = (key: SortKey, label: string, right = false) => (
    <UnstyledButton
      onClick={() => sortBy(key)}
      aria-label={`Sort by ${label.toLowerCase()}`}
      style={{ font: 'inherit', fontWeight: 'inherit' }}
    >
      <Group gap={4} wrap="nowrap" justify={right ? 'flex-end' : undefined}>
        {label}
        {sort.key === key ? (
          sort.dir === 1 ? (
            <IconArrowDown size={14} />
          ) : (
            <IconArrowUp size={14} />
          )
        ) : (
          <IconSelector size={14} color="var(--tt-muted)" />
        )}
      </Group>
    </UnstyledButton>
  );
  const go = () => {
    localStorage.setItem(picksKey(me.userId), JSON.stringify(picked.map(Number)));
    navigate(entryUrl(picked));
  };
  const allPicked = picked.length === tickable.length;
  const toggle = (id: number) =>
    setPicked((ids) =>
      ids.includes(String(id)) ? ids.filter((x) => x !== String(id)) : [...ids, String(id)],
    );
  const selectAll = () => setPicked(tickable.map((p) => String(p.projectId)));
  const button = (
    <Button onClick={go} disabled={!picked.length} size={phone ? 'md' : 'sm'} fullWidth={phone}>
      Next
    </Button>
  );
  // List header: what the list is, search, sort and Next. Sticks under the app bar on desktop,
  // so Next is in reach with 30+ projects.
  const toolbar = (
    <Group
      justify="space-between"
      gap="sm"
      p={phone ? 'xs' : 'md'}
      style={{
        borderBottom: '1px solid var(--tt-border)',
        background: 'inherit',
        borderRadius: 'inherit',
        borderBottomLeftRadius: 0,
        borderBottomRightRadius: 0,
        ...(phone ? {} : { position: 'sticky', top: 56, zIndex: 3 }),
      }}
    >
      <Group gap="sm" style={{ flex: phone ? '1 1 100%' : undefined }}>
        <Text fw={600}>Projects</Text>
        {(tickable.length > 6 || !phone) && (
          <TextInput
            leftSection={<IconSearch size={16} />}
            placeholder="Search projects"
            aria-label="Search projects"
            value={search}
            onChange={(e) => setSearch(e.currentTarget.value)}
            size="sm"
            w={phone ? '100%' : 280}
          />
        )}
        <Select
          aria-label="Sort projects"
          leftSection={<IconArrowsSort size={16} />}
          data={SORT_OPTIONS}
          value={sort.key}
          onChange={(v) => v && setSort({ key: v as SortKey, dir: 1 })}
          allowDeselect={false}
          size="sm"
          w={phone ? '100%' : 190}
        />
      </Group>
      {phone ? (
        <Checkbox
          label="Select all"
          checked={allPicked}
          indeterminate={picked.length > 0 && !allPicked}
          onChange={() => (allPicked ? setPicked([]) : selectAll())}
          px="xs"
        />
      ) : (
        <Group gap="sm" wrap="nowrap">
          <Text size="sm" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
            {picked.length} of {tickable.length} selected
          </Text>
          {button}
        </Group>
      )}
    </Group>
  );

  return (
    <Stack pb={phone ? 90 : 0}>
      {header}
      {phone ? (
        <Card padding={0}>
          {toolbar}
          {shown.map((p) => (
            <Group key={p.projectId} wrap="nowrap" gap={0} pr="xs">
              <Checkbox
                checked={picked.includes(String(p.projectId))}
                onChange={() => toggle(p.projectId)}
                p="sm"
                px="md"
                style={{ flex: 1, minWidth: 0 }}
                label={`${p.customerName} · ${p.projectName}`}
                description={[
                  p.status.status === 'notStarted'
                    ? 'Not started'
                    : p.status.status === 'draft'
                      ? 'Draft'
                      : 'Rejected',
                  hint(p, lastPicks, view.weekStart),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                styles={{ body: { minHeight: 44, alignItems: 'center' } }}
              />
              <PinButton
                project={p}
                pinned={pinned.includes(p.projectId)}
                onToggle={() => togglePin(p)}
              />
            </Group>
          ))}
        </Card>
      ) : (
        <Card padding={0} style={{ overflow: 'visible' }}>
          {toolbar}
          <Table verticalSpacing="sm" highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th w={60}>
                  <Checkbox
                    aria-label="Select all projects"
                    checked={allPicked}
                    indeterminate={picked.length > 0 && !allPicked}
                    onChange={() => (allPicked ? setPicked([]) : selectAll())}
                  />
                </Table.Th>
                <Table.Th w={44} aria-label="Pinned" />
                <Table.Th>{sortHeader('project', 'Project')}</Table.Th>
                <Table.Th w={210}>{sortHeader('thisWeek', 'This week')}</Table.Th>
                <Table.Th w={130} ta="right">
                  {sortHeader('lastWeek', 'Last week', true)}
                </Table.Th>
                {/* Clear gap after the right-aligned numbers before left-aligned text. */}
                <Table.Th w={300} pl={48}>
                  Approvers
                </Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {shown.map((p) => (
                <Table.Tr key={p.projectId}>
                  <Table.Td>
                    <Checkbox
                      checked={picked.includes(String(p.projectId))}
                      onChange={() => toggle(p.projectId)}
                      aria-label={`${p.customerName} · ${p.projectName}`}
                    />
                  </Table.Td>
                  <Table.Td px={0}>
                    <PinButton
                      project={p}
                      pinned={pinned.includes(p.projectId)}
                      onToggle={() => togglePin(p)}
                    />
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
                      {projectTotal(p.cells) > 0 && (
                        <Text size="sm" className="num">
                          {fmtHours(projectTotal(p.cells))} h
                        </Text>
                      )}
                    </Group>
                  </Table.Td>
                  <Table.Td ta="right" className="num">
                    {p.lastWeekHours ? `${fmtHours(p.lastWeekHours)} h` : '–'}
                  </Table.Td>
                  <Table.Td pl={48}>
                    <Text size="sm">{p.route.map((r) => r.name).join(', ') || '—'}</Text>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
          {!shown.length && (
            <Text size="sm" c="dimmed" ta="center" py="md">
              No projects match.
            </Text>
          )}
        </Card>
      )}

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

      {phone ? (
        <Paper
          withBorder
          radius={0}
          p="md"
          pos="fixed"
          left={0}
          right={0}
          bottom="calc(64px + env(safe-area-inset-bottom))"
          style={{ zIndex: 100 }}
        >
          <Text size="xs" c="dimmed" mb={6}>
            {picked.length} of {tickable.length} selected
          </Text>
          {button}
        </Paper>
      ) : null}
    </Stack>
  );
}
