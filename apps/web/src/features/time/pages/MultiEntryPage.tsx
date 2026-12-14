import { Anchor, Badge, Box, Button, Card, Grid, Group, NumberInput, Paper, Progress, Stack, Text, UnstyledButton } from '@mantine/core';
import { IconChevronRight } from '@tabler/icons-react';
import { isValidWeekStart, ProjectWeek, todayIso } from '@timetrax/shared';
import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { DayStrip } from '@/components/DayStrip';
import { PageHeader } from '@/components/PageHeader';
import { SaveIndicator } from '@/components/SaveIndicator';
import { ErrorState, LoadingState } from '@/components/States';
import { WeekSwitcher } from '@/components/WeekSwitcher';
import { fmtDayLong, fmtHours, fmtWeek, fmtWeekday, plural } from '@/lib/format';
import { useIsDesktop, useIsPhone } from '@/lib/responsive';
import { CellPanel } from '../components/CellPanel';
import { EntrySheet, EntryTarget } from '../components/EntryEditor';
import { DayTotalsCard, GridHandlers, gridKeyDown, ProjectCard } from '../components/ProjectGrid';
import { cellTotal, dayTotals, getCell, isEditable, projectTotal, rowTotal, setCell, typedHoursPatch, weekTotals } from '../model/grid';
import { useWeekEditor, WeekEditor } from '../useWeekEditor';
import { applyEntry } from './WeekPage';

const FOLD_AFTER = 5;

/** C8: step 2 of 2. Every ticked project with its tasks open; one save carries every project (NF-44). */
export function MultiEntryPage() {
  const { weekStart = '' } = useParams();
  if (!isValidWeekStart(weekStart)) return <Navigate to="/time" replace />;
  return <MultiEntry key={weekStart} weekStart={weekStart} />;
}

function MultiEntry({ weekStart }: { weekStart: string }) {
  const editor = useWeekEditor(weekStart);
  const [params] = useSearchParams();
  const phone = useIsPhone();
  const navigate = useNavigate();
  const [target, setTarget] = useState<EntryTarget | null>(null);
  const ids = (params.get('projects') ?? '').split(',').map(Number).filter(Boolean);
  const { view, query } = editor;

  if (query.isPending) return <LoadingState rows={5} />;
  if (query.isError || !view) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;

  const picked = view.projects.filter((p) => ids.includes(p.projectId));
  if (!picked.length) return <Navigate to={`/time/${weekStart}/projects`} replace />;
  const others = view.projects.filter((p) => !ids.includes(p.projectId));

  const goSubmit = async () => {
    await editor.flush();
    const withHours = picked.filter((p) => isEditable(p) && projectTotal(p.cells) > 0).map((p) => p.projectId);
    navigate(`/time/${weekStart}/submit${withHours.length ? `?projects=${withHours.join(',')}` : ''}`);
  };
  const changeUrl = `/time/${weekStart}/projects${params.get('day') ? `?day=${params.get('day')}` : ''}`;
  // Switching week keeps the same projects.
  const weekUrl = (w: string) => `/time/${w}/entry?projects=${ids.join(',')}`;
  const props = { editor, picked, others, weekStart, setTarget, goSubmit, changeUrl, weekUrl };

  return (
    <>
      {phone ? <PhoneEntry {...props} /> : <DesktopEntry {...props} />}
      <EntrySheet view={view} target={target} onApply={applyEntry(editor)} onClose={() => setTarget(null)} />
    </>
  );
}

interface Props {
  editor: WeekEditor;
  picked: ProjectWeek[];
  others: ProjectWeek[];
  weekStart: string;
  setTarget: (t: EntryTarget) => void;
  goSubmit: () => Promise<void>;
  changeUrl: string;
  weekUrl: (weekStart: string) => string;
}

function DesktopEntry({ editor, picked, others, weekStart, setTarget, goSubmit, changeUrl, weekUrl }: Props) {
  const view = editor.view!;
  const wide = useIsDesktop();
  const [panelCell, setPanelCell] = useState<EntryTarget | null>(null);
  const handlers: GridHandlers = {
    onTyped: (projectId, taskId, date, hours, isLeave) => editor.setCell(projectId, taskId, date, typedHoursPatch(hours, isLeave)),
    onOpen: setTarget,
    onFocusCell: setPanelCell,
  };
  const copyLeft = (el: HTMLElement) => {
    const p = view.projects.find((x) => x.projectId === Number(el.dataset.project));
    const prev = view.days[view.days.indexOf(el.dataset.date!) - 1];
    if (!p || !prev) return;
    const v = getCell(p.cells, Number(el.dataset.task), prev);
    editor.setCell(p.projectId, Number(el.dataset.task), el.dataset.date!, v);
  };
  let offset = 0;

  return (
    <>
      <PageHeader
        title="Enter hours"
        subtitle={`${fmtWeek(weekStart)} · step 2 of 2`}
        back={changeUrl}
        actions={
          <>
            <SaveIndicator state={editor.saveState} />
            <Button onClick={() => void goSubmit()}>Review & submit</Button>
          </>
        }
      />
      <Group gap="xs" mb="md">
        <WeekSwitcher weekStart={weekStart} to={weekUrl} />
        <Text size="sm" c="dimmed" ml="sm">
          Entering hours for
        </Text>
        {picked.map((p) => (
          <Badge key={p.projectId} variant="light" tt="none">
            {p.customerName}
          </Badge>
        ))}
        <Anchor component={Link} to={changeUrl} size="sm">
          Change projects
        </Anchor>
      </Group>
      <Grid gutter="md">
        <Grid.Col span={wide ? 9 : 12}>
          <Stack gap="md" onKeyDown={(e) => gridKeyDown(e, handlers, copyLeft)}>
            {picked.map((p) => {
              const rowOffset = offset;
              offset += p.tasks.length;
              return <ProjectCard key={p.projectId} project={p} days={view.days} rowOffset={rowOffset} handlers={handlers} collapsible={false} foldLeave />;
            })}
            <DayTotalsCard projects={view.projects} days={view.days} title="All projects" lockedRows={others} />
          </Stack>
        </Grid.Col>
        <Grid.Col span={wide ? 3 : 12}>
          <Box pos="sticky" top={80}>
            <CellPanel projects={picked} days={view.days} target={panelCell} onSelect={setPanelCell} onChange={editor.setCell} />
          </Box>
        </Grid.Col>
      </Grid>
    </>
  );
}

function PhoneEntry({ editor, picked, weekStart, setTarget, goSubmit, changeUrl, weekUrl }: Props) {
  const view = editor.view!;
  const [params, setParams] = useSearchParams();
  const today = todayIso();
  const day = params.get('day') && view.days.includes(params.get('day')!) ? params.get('day')! : view.days.includes(today) ? today : view.days[0]!;
  const totals = useMemo(() => dayTotals(view.projects, view.days), [view]);
  const week = weekTotals(view.projects).total;
  const dayIndex = view.days.indexOf(day);
  const nextDay = view.days[dayIndex + 1];
  const setDay = (d: string) => {
    const next = new URLSearchParams(params);
    next.set('day', d);
    setParams(next, { replace: true });
  };

  // Nearest earlier day with hours on these projects, for "Copy <day>'s hours".
  const copySource = [...view.days.slice(0, dayIndex)].reverse().find((d) => picked.some((p) => p.cells.some((c) => c.date === d)));
  const copyFrom = (source: string) => {
    for (const p of picked.filter(isEditable)) {
      editor.setProjectCells(p.projectId, (cells) =>
        cells
          .filter((c) => c.date === source)
          .reduce((acc, c) => (cellTotal(getCell(acc, c.taskId, day)) ? acc : setCell(acc, c.taskId, day, { billable: c.billable, nonBillable: c.nonBillable, billableDescription: c.billableDescription, nonBillableDescription: c.nonBillableDescription })), cells),
      );
    }
  };

  return (
    <Box pb={90}>
      <PageHeader
        title="Enter hours"
        subtitle={`${fmtWeek(weekStart)} · ${plural(picked.length, 'project')} · step 2/2`}
        back={changeUrl}
        actions={
          <Anchor component={Link} to={changeUrl} size="sm">
            Change
          </Anchor>
        }
      />
      <Box mb="sm">
        <WeekSwitcher weekStart={weekStart} to={weekUrl} />
      </Box>
      <DayStrip days={view.days} totals={totals} selected={day} onSelect={setDay} />
      <Group gap="xs" mt="sm" mb="md" wrap="nowrap">
        <Text size="sm" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
          Week {fmtHours(week)} of {view.expectedHours} h
        </Text>
        <Progress value={Math.min(100, (week / view.expectedHours) * 100)} style={{ flex: 1 }} aria-label="Week progress" />
      </Group>
      <Group justify="space-between" mb="xs">
        <Text fw={600} size="lg">
          {fmtDayLong(day)}
        </Text>
        <Text fw={700} className="num" c={(totals[day] ?? 0) > 24 ? 'var(--tt-danger)' : undefined}>
          {fmtHours(totals[day] ?? 0)} h
        </Text>
      </Group>
      {(totals[day] ?? 0) > 24 && (
        <Text size="sm" c="var(--tt-danger)" mb="xs">
          Over 24 h on {fmtWeekday(day)}. A day can have at most 24 h.
        </Text>
      )}
      <Stack gap="sm">
        {picked.map((p) => (
          <PhoneProjectCard key={p.projectId} project={p} day={day} editor={editor} onOpen={setTarget} />
        ))}
      </Stack>
      <Group grow mt="md">
        <Button variant="default" onClick={() => setTarget({ date: day })}>
          Holiday or vacation
        </Button>
        {copySource && (
          <Button variant="default" onClick={() => copyFrom(copySource)}>
            Copy {fmtWeekday(copySource)}’s hours
          </Button>
        )}
      </Group>
      {nextDay && (
        <Button fullWidth mt="sm" variant="light" rightSection={<IconChevronRight size={16} />} onClick={() => setDay(nextDay)}>
          Next: {fmtDayLong(nextDay)}
        </Button>
      )}
      <Paper withBorder radius={0} px="md" py="xs" pos="fixed" left={0} right={0} bottom="calc(64px + env(safe-area-inset-bottom))" style={{ zIndex: 100 }}>
        <Group justify="space-between" wrap="nowrap">
          <SaveIndicator state={editor.saveState} />
          <Button onClick={() => void goSubmit()}>Review & submit</Button>
        </Group>
      </Paper>
    </Box>
  );
}

function PhoneProjectCard({ project, day, editor, onOpen }: { project: ProjectWeek; day: string; editor: WeekEditor; onOpen: (t: EntryTarget) => void }) {
  const [showAll, setShowAll] = useState(false);
  const editable = isEditable(project);
  const work = project.tasks.filter((t) => !t.isLeave);
  const withHours = work.filter((t) => rowTotal(project.cells, t.taskId) > 0);
  const tasks = work.length > FOLD_AFTER && !showAll ? (withHours.length ? withHours : work.slice(0, FOLD_AFTER)) : work;
  const hidden = work.length - tasks.length;

  return (
    <Card padding="sm">
      <Text fw={600} size="sm" mb={4}>
        {project.customerName} · {project.projectName}
      </Text>
      {!editable && (
        <Text size="sm" c="dimmed">
          Submitted in another window or already approved; it can't be changed here.
        </Text>
      )}
      {tasks.map((t) => {
        const cell = getCell(project.cells, t.taskId, day);
        const desc = cell.billableDescription || cell.nonBillableDescription;
        return (
          <Group key={t.taskId} justify="space-between" wrap="nowrap" py={6} style={{ borderTop: '1px solid var(--tt-border)' }}>
            <UnstyledButton onClick={() => onOpen({ projectId: project.projectId, taskId: t.taskId, date: day })} style={{ flex: 1, minWidth: 0, minHeight: 44 }}>
              <Text size="sm" fw={500}>
                {t.name}
              </Text>
              <Text size="xs" c={desc ? 'dimmed' : 'anchor'} lineClamp={1}>
                {desc || 'Description and non-billable'}
              </Text>
            </UnstyledButton>
            <NumberInput
              aria-label={`${t.name} hours on ${fmtDayLong(day)}`}
              value={cell.billable || ''}
              onChange={(v) => editor.setCell(project.projectId, t.taskId, day, { billable: Math.min(24, Math.max(0, Number(v) || 0)) })}
              disabled={!editable}
              inputMode="decimal"
              hideControls
              decimalScale={2}
              allowNegative={false}
              w={80}
              size="md"
              styles={{ input: { height: 44, textAlign: 'center', fontWeight: 600 } }}
            />
          </Group>
        );
      })}
      {hidden > 0 && (
        <Anchor component="button" size="sm" onClick={() => setShowAll(true)}>
          {plural(hidden, 'more task')}
        </Anchor>
      )}
    </Card>
  );
}
