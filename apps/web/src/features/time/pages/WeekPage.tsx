import {
  Box,
  Button,
  Checkbox,
  Grid,
  Group,
  Menu,
  ActionIcon,
  Paper,
  Progress,
  SegmentedControl,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconCopy, IconDots, IconHistory, IconListCheck, IconPlus } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { addDays, isValidWeekStart, todayIso, WeekView, weekStartOf } from '@timetrax/shared';
import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { DayStrip } from '@/components/DayStrip';
import { PageHeader } from '@/components/PageHeader';
import { ResponsiveSheet } from '@/components/ResponsiveSheet';
import { SaveIndicator } from '@/components/SaveIndicator';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { WeekSwitcher } from '@/components/WeekSwitcher';
import { keys } from '@/lib/api/keys';
import { fmtDayLong, fmtHours } from '@/lib/format';
import { useIsDesktop, useIsPhone } from '@/lib/responsive';
import { CellPanel } from '../components/CellPanel';
import { DayList } from '../components/DayList';
import { EntrySheet, EntryTarget } from '../components/EntryEditor';
import { DayTotalsCard, GridHandlers, gridKeyDown, ProjectCard } from '../components/ProjectGrid';
import { copyInto, dayTotals, isEditable, setCell, submittable, typedHoursPatch, weekTotals } from '../model/grid';
import { fetchWeek, useWeekEditor, WeekEditor } from '../useWeekEditor';

export function CurrentWeekRedirect() {
  return <Navigate to={`/time/${weekStartOf(todayIso())}`} replace />;
}

/** "Time" in the nav: choose projects for this week (C7), then enter their hours (C8). */
export function TimeLanding() {
  return <Navigate to={`/time/${weekStartOf(todayIso())}/projects`} replace />;
}

export function WeekPage() {
  const { weekStart = '' } = useParams();
  if (!isValidWeekStart(weekStart)) return <CurrentWeekRedirect />;
  return <WeekScreen key={weekStart} weekStart={weekStart} />;
}

/** Applies C3 results: the same value on one or more days of one task. */
export function applyEntry(editor: WeekEditor) {
  return (projectId: number, taskId: number, updates: { date: string; value: Parameters<typeof setCell>[3] }[]) =>
    editor.setProjectCells(projectId, (cells) => updates.reduce((acc, u) => setCell(acc, taskId, u.date, u.value), cells));
}

function WeekScreen({ weekStart }: { weekStart: string }) {
  const editor = useWeekEditor(weekStart);
  const phone = useIsPhone();
  const [target, setTarget] = useState<EntryTarget | null>(null);
  const [copyOpen, setCopyOpen] = useState(false);
  const navigate = useNavigate();
  const { view, query } = editor;

  if (query.isPending) return <LoadingState rows={5} />;
  if (query.isError || !view) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;

  const toSubmit = submittable(view);
  const goSubmit = async () => {
    await editor.flush();
    navigate(`/time/${weekStart}/submit`);
  };
  const shared = { view, editor, weekStart, setTarget, openCopy: () => setCopyOpen(true), goSubmit, submitCount: toSubmit.length };

  return (
    <>
      {phone ? <PhoneWeek {...shared} /> : <DesktopWeek {...shared} />}
      <EntrySheet view={view} target={target} onApply={applyEntry(editor)} onClose={() => setTarget(null)} />
      <CopyLastWeekSheet opened={copyOpen} onClose={() => setCopyOpen(false)} view={view} editor={editor} />
    </>
  );
}

interface ScreenProps {
  view: WeekView;
  editor: WeekEditor;
  weekStart: string;
  setTarget: (t: EntryTarget | null) => void;
  openCopy: () => void;
  goSubmit: () => Promise<void>;
  submitCount: number;
}

function DesktopWeek({ view, editor, weekStart, setTarget, openCopy, goSubmit, submitCount }: ScreenProps) {
  const wide = useIsDesktop();
  const [params] = useSearchParams();
  const [panelCell, setPanelCell] = useState<EntryTarget | null>(null);
  const totals = weekTotals(view.projects);

  useEffect(() => {
    const p = params.get('project');
    if (p) document.getElementById(`project-${p}`)?.scrollIntoView({ block: 'start' });
  }, [params]);

  const handlers: GridHandlers = {
    onTyped: (projectId, taskId, date, hours, isLeave) => editor.setCell(projectId, taskId, date, typedHoursPatch(hours, isLeave)),
    onOpen: setTarget,
    onFocusCell: setPanelCell,
  };
  const copyLeft = (el: HTMLElement) => {
    const projectId = Number(el.dataset.project);
    const taskId = Number(el.dataset.task);
    const date = el.dataset.date!;
    const project = view.projects.find((p) => p.projectId === projectId);
    const prev = view.days[view.days.indexOf(date) - 1];
    if (!project || !prev) return;
    const source = project.cells.find((c) => c.taskId === taskId && c.date === prev);
    if (!source) return;
    const { billable, nonBillable, billableDescription, nonBillableDescription } = source;
    editor.setCell(projectId, taskId, date, { billable, nonBillable, billableDescription, nonBillableDescription });
  };

  let rowOffset = 0;
  const panelProjects = view.projects.filter((p) => p.projectId === panelCell?.projectId);

  return (
    <>
      <PageHeader
        title="Time"
        subtitle={`${fmtHours(totals.total)} h this week · ${fmtHours(totals.billable)} billable · ${fmtHours(totals.nonBillable)} non-billable`}
        actions={<TimeSwitch value="week" />}
      />
      <Group justify="space-between" mb="md" gap="sm">
        <Group gap="sm">
          <WeekSwitcher weekStart={weekStart} to={(w) => `/time/${w}`} />
          <SaveIndicator state={editor.saveState} />
        </Group>
        <Group gap="xs">
          <Button variant="default" leftSection={<IconListCheck size={16} />} component={Link} to={`/time/${weekStart}/projects`}>
            Choose projects
          </Button>
          <Button variant="default" leftSection={<IconCopy size={16} />} onClick={openCopy}>
            Copy last week
          </Button>
          <Button onClick={() => void goSubmit()} disabled={!submitCount}>
            Review & submit{submitCount ? ` (${submitCount})` : ''}
          </Button>
        </Group>
      </Group>

      {!view.projects.length ? (
        <EmptyState title="You're not assigned to any projects this week.">Your admin adds you to projects.</EmptyState>
      ) : (
        <Grid gutter="md">
          <Grid.Col span={wide ? 9 : 12}>
            <Stack gap="md" onKeyDown={(e) => gridKeyDown(e, handlers, copyLeft)}>
              {view.projects.map((p) => {
                const offset = rowOffset;
                rowOffset += p.tasks.length;
                return (
                  <ProjectCard
                    key={p.projectId}
                    project={p}
                    days={view.days}
                    rowOffset={offset}
                    handlers={handlers}
                    defaultOpen={p.status.status !== 'notStarted' || !!params.get('project') || view.projects.length <= 2}
                  />
                );
              })}
              <DayTotalsCard projects={view.projects} days={view.days} />
            </Stack>
          </Grid.Col>
          <Grid.Col span={wide ? 3 : 12}>
            <Box pos="sticky" top={80}>
              <CellPanel
                projects={panelProjects.length ? panelProjects : view.projects.filter(isEditable).slice(0, 1)}
                days={view.days}
                target={panelCell}
                onSelect={setPanelCell}
                onChange={editor.setCell}
              />
            </Box>
          </Grid.Col>
        </Grid>
      )}
    </>
  );
}

function PhoneWeek({ view, editor, weekStart, setTarget, openCopy, goSubmit, submitCount }: ScreenProps) {
  const [params, setParams] = useSearchParams();
  const today = todayIso();
  const day = params.get('day') && view.days.includes(params.get('day')!) ? params.get('day')! : view.days.includes(today) ? today : view.days[0]!;
  const totals = useMemo(() => dayTotals(view.projects, view.days), [view]);
  const week = weekTotals(view.projects).total;
  const canAdd = view.projects.some(isEditable);

  return (
    <Box pb={80}>
      <Group justify="space-between" mb="sm" wrap="nowrap">
        <WeekSwitcher weekStart={weekStart} to={(w) => `/time/${w}`} />
        <Menu position="bottom-end">
          <Menu.Target>
            <ActionIcon variant="subtle" color="gray" size="lg" aria-label="More actions">
              <IconDots size={20} />
            </ActionIcon>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item leftSection={<IconCopy size={16} />} onClick={openCopy}>
              Copy last week
            </Menu.Item>
            <Menu.Item leftSection={<IconHistory size={16} />} component={Link} to="/time/history">
              My timesheets
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </Group>
      <DayStrip days={view.days} totals={totals} selected={day} onSelect={(d) => setParams({ day: d }, { replace: true })} />
      <Group gap="xs" mt="sm" mb="md" wrap="nowrap">
        <Text size="sm" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
          Week {fmtHours(week)} of {view.expectedHours} h
        </Text>
        <Progress value={Math.min(100, (week / view.expectedHours) * 100)} style={{ flex: 1 }} aria-label="Week progress" />
      </Group>
      <Group justify="space-between" mb="xs">
        <Title order={2}>{fmtDayLong(day)}</Title>
        <Text fw={700} className="num">
          {fmtHours(totals[day] ?? 0)} h
        </Text>
      </Group>
      {!view.projects.length ? (
        <EmptyState title="You're not assigned to any projects this week.">Your admin adds you to projects.</EmptyState>
      ) : (
        <DayList projects={view.projects} date={day} weekStart={weekStart} onOpen={setTarget} />
      )}
      {canAdd && (
        <Group grow mt="md">
          <Button leftSection={<IconPlus size={18} />} size="md" onClick={() => setTarget({ date: day })}>
            Add time
          </Button>
          <Button variant="default" size="md" component={Link} to={`/time/${weekStart}/projects?day=${day}`}>
            Several projects
          </Button>
        </Group>
      )}
      <Paper
        withBorder
        radius={0}
        px="md"
        py="xs"
        pos="fixed"
        left={0}
        right={0}
        bottom="calc(64px + env(safe-area-inset-bottom))"
        style={{ zIndex: 100, boxShadow: '0 -4px 16px rgba(16,24,40,0.08)' }}
      >
        <Group justify="space-between" wrap="nowrap">
          <SaveIndicator state={editor.saveState} />
          <Button onClick={() => void goSubmit()} disabled={!submitCount}>
            Review & submit
          </Button>
        </Group>
      </Paper>
    </Box>
  );
}

/** "Enter time | History" switch in the Time header (C1, C6, C7). */
export function TimeSwitch({ value }: { value: 'week' | 'history' }) {
  const navigate = useNavigate();
  return (
    <SegmentedControl
      value={value}
      onChange={(v) => navigate(v === 'week' ? '/time' : '/time/history')}
      data={[
        { value: 'week', label: 'Enter time' },
        { value: 'history', label: 'History' },
      ]}
    />
  );
}

/** NF-03: copy last week's hours and descriptions into empty cells; never overwrites. */
function CopyLastWeekSheet({ opened, onClose, view, editor }: { opened: boolean; onClose: () => void; view: WeekView; editor: WeekEditor }) {
  const qc = useQueryClient();
  const editable = view.projects.filter(isEditable);
  const [picked, setPicked] = useState<string[]>(() => editable.map((p) => String(p.projectId)));
  const [busy, setBusy] = useState(false);

  const copy = async () => {
    setBusy(true);
    try {
      const prevStart = addDays(view.weekStart, -7);
      const prev = await qc.fetchQuery({ queryKey: keys.week(prevStart), queryFn: () => fetchWeek(prevStart) });
      let copied = 0;
      for (const id of picked.map(Number)) {
        const source = prev.projects.find((p) => p.projectId === id);
        if (!source?.cells.length) continue;
        editor.setProjectCells(id, (cells) => copyInto(cells, source.cells, (d) => addDays(d, 7)));
        copied++;
      }
      notifications.show({ message: copied ? `Copied last week into ${copied} ${copied === 1 ? 'project' : 'projects'}.` : 'Last week has no hours on those projects.' });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ResponsiveSheet opened={opened} onClose={onClose} title="Copy last week" size="md">
      <Stack>
        <Text size="sm" c="dimmed">
          Hours and descriptions go into empty cells only. Nothing you've typed this week is overwritten.
        </Text>
        <Checkbox.Group value={picked} onChange={setPicked} label="Projects">
          <Stack gap="xs" mt="xs">
            {editable.map((p) => (
              <Checkbox key={p.projectId} value={String(p.projectId)} label={`${p.customerName} · ${p.projectName}`} description={`${fmtHours(p.lastWeekHours)} h last week`} />
            ))}
          </Stack>
        </Checkbox.Group>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void copy()} loading={busy} disabled={!picked.length}>
            Copy into {picked.length} {picked.length === 1 ? 'project' : 'projects'}
          </Button>
        </Group>
      </Stack>
    </ResponsiveSheet>
  );
}
