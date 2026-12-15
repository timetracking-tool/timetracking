import { ActionIcon, Alert, Anchor, Badge, Box, Card, Collapse, Group, Stack, Table, Text, Tooltip, UnstyledButton } from '@mantine/core';
import { IconChevronDown, IconChevronRight, IconLock, IconReceipt } from '@tabler/icons-react';
import { isWeekend, ProjectWeek, todayIso } from '@timetrax/shared';
import { ClipboardEvent, createContext, KeyboardEvent, MouseEvent, ReactNode, useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { StatusBadge } from '@/components/StatusBadge';
import { fmtDay, fmtDom, fmtHours, fmtDate, fmtMoney, fmtWeekday, plural } from '@/lib/format';
import {
  cellTotal,
  CellValue,
  dayTotal,
  getCell,
  hasDescription,
  isEditable,
  isSplit,
  projectTotal,
  rowTotal,
  typedHoursPatch,
} from '../model/grid';
import type { EntryTarget } from './EntryEditor';

export interface GridHandlers {
  onTyped: (projectId: number, taskId: number, date: string, hours: number, isLeave: boolean) => void;
  onOpen: (target: EntryTarget) => void;
  onFocusCell?: (target: EntryTarget) => void;
}

const parseHours = (s: string): number | null => {
  if (s.trim() === '') return 0;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n <= 24 ? Math.round(n * 100) / 100 : null;
};

/** One editable grid cell. Split cells open the entry sheet so parts and total can't disagree. */
function CellInput(props: {
  projectId: number;
  taskId: number;
  taskName: string;
  date: string;
  value: CellValue;
  isLeave: boolean;
  editable: boolean;
  row: number;
  col: number;
  handlers: GridHandlers;
}) {
  const { projectId, taskId, taskName, date, value, isLeave, editable, row, col, handlers } = props;
  const total = cellTotal(value);
  const [text, setText] = useState(total ? String(total) : '');
  const [focused, setFocused] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const marks = useContext(GridMarks);
  const key = `${projectId}:${taskId}:${date}`;
  const markStyle = {
    background: marks.selected.has(key) ? 'var(--mantine-color-trax-light)' : undefined,
    outline: marks.copied === key ? '1.5px dashed var(--mantine-color-trax-6)' : undefined,
    outlineOffset: -2,
    borderRadius: 6,
  };

  // Follow outside changes (Ctrl+D, side panel) even while focused, but keep what is being typed ("1." while total is 1).
  useEffect(() => {
    setText((t) => {
      const typed = parseHours(t);
      if (focused && (typed === null || typed === total)) return t;
      return total ? String(total) : '';
    });
  }, [total, focused]);

  const described = hasDescription(value);
  const label = `${taskName}, ${fmtDay(date)}, ${fmtHours(total)} hours${described ? ', has a description' : ''}${value.nonBillable > 0 ? ', includes non-billable hours' : ''}`;
  const target = { projectId, taskId, date };
  const markers = (
    <>
      {described && (
        <Box
          aria-hidden
          style={{ position: 'absolute', top: 0, right: 0, width: 0, height: 0, borderTop: '8px solid var(--mantine-color-trax-5)', borderLeft: '8px solid transparent' }}
        />
      )}
      {value.nonBillable > 0 && !isLeave && (
        <Box aria-hidden style={{ position: 'absolute', bottom: 4, left: 5, width: 5, height: 5, borderRadius: 5, background: 'var(--mantine-color-orange-6)' }} />
      )}
    </>
  );
  const common = {
    'data-row': row,
    'data-col': col,
    'data-project': projectId,
    'data-task': taskId,
    'data-date': date,
    'data-leave': isLeave ? '1' : '0',
    'aria-label': label,
  };

  if (!editable || isSplit(value)) {
    return (
      <UnstyledButton
        {...common}
        onClick={() => handlers.onOpen(target)}
        onFocus={() => handlers.onFocusCell?.(target)}
        className="num"
        style={{ ...markStyle, position: 'relative', width: '100%', height: 'var(--tt-cell-h)', textAlign: 'center', color: editable ? undefined : 'var(--tt-muted)' }}
      >
        {total ? fmtHours(total) : '·'}
        {markers}
      </UnstyledButton>
    );
  }

  return (
    <Box style={{ ...markStyle, position: 'relative' }}>
      <input
        {...common}
        inputMode="decimal"
        value={text}
        onFocus={(e) => {
          setFocused(true);
          e.currentTarget.select();
          handlers.onFocusCell?.(target);
        }}
        onBlur={() => {
          setFocused(false);
          setInvalid(false);
        }}
        onChange={(e) => {
          setText(e.currentTarget.value);
          const h = parseHours(e.currentTarget.value);
          setInvalid(h === null);
          if (h !== null) handlers.onTyped(projectId, taskId, date, h, isLeave);
        }}
        onDoubleClick={() => handlers.onOpen(target)}
        aria-invalid={invalid}
        className="num"
        style={{
          width: '100%',
          height: 'var(--tt-cell-h)',
          textAlign: 'center',
          border: `1px solid ${invalid ? 'var(--mantine-color-red-7)' : 'transparent'}`,
          borderRadius: 6,
          background: 'transparent',
          font: 'inherit',
          color: 'inherit',
          outlineColor: 'var(--mantine-color-trax-6)',
        }}
      />
      {markers}
    </Box>
  );
}

/** Ctrl+D: copy hours and descriptions from the previous day of the same task. An empty source clears the cell. */
export function copyFromLeft(projects: ProjectWeek[], days: string[], el: HTMLElement, setCell: (projectId: number, taskId: number, date: string, patch: Partial<CellValue>) => void) {
  const project = projects.find((p) => p.projectId === Number(el.dataset.project));
  const date = el.dataset.date!;
  const prev = days[days.indexOf(date) - 1];
  if (!project || !prev || !isEditable(project)) return;
  const taskId = Number(el.dataset.task);
  setCell(project.projectId, taskId, date, getCell(project.cells, taskId, prev));
}

/** Arrow keys move, Enter opens C3, Ctrl+D copies the cell to the left (frontend-design §7.6). */
export function gridKeyDown(e: KeyboardEvent<HTMLElement>, handlers: GridHandlers, copyLeft: (el: HTMLElement) => void) {
  const el = e.target as HTMLElement;
  const row = Number(el.dataset.row);
  const col = Number(el.dataset.col);
  if (!el.dataset.date || Number.isNaN(row)) return;
  const focus = (next: HTMLElement | undefined) => {
    if (!next) return;
    e.preventDefault();
    next.focus();
  };
  // Nearest visible row up or down: folded leave rows and collapsed projects leave gaps.
  const vertical = (dir: 1 | -1) => {
    const column = [...e.currentTarget.querySelectorAll<HTMLElement>(`[data-col="${col}"]`)];
    const rows = column.filter((c) => (Number(c.dataset.row) - row) * dir > 0);
    rows.sort((a, b) => (Number(a.dataset.row) - Number(b.dataset.row)) * dir);
    // Hidden cells refuse focus; take the first one that accepts it.
    for (const next of rows) {
      next.focus();
      if (document.activeElement === next) {
        e.preventDefault();
        return;
      }
    }
  };
  const input = el as HTMLInputElement;
  if (e.key === 'ArrowRight' && (input.selectionStart == null || input.selectionStart === input.value.length)) {
    focus(e.currentTarget.querySelector<HTMLElement>(`[data-row="${row}"][data-col="${col + 1}"]`) ?? undefined);
  } else if (e.key === 'ArrowLeft' && !input.selectionStart) {
    focus(e.currentTarget.querySelector<HTMLElement>(`[data-row="${row}"][data-col="${col - 1}"]`) ?? undefined);
  } else if (e.key === 'ArrowDown') vertical(1);
  else if (e.key === 'ArrowUp') vertical(-1);
  else if (e.key === 'Enter') {
    e.preventDefault();
    handlers.onOpen({ projectId: Number(el.dataset.project), taskId: Number(el.dataset.task), date: el.dataset.date });
  } else if (e.key.toLowerCase() === 'd' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
    e.preventDefault();
    copyLeft(el);
  }
}

type SetCell = (projectId: number, taskId: number, date: string, patch: Partial<CellValue>) => void;
interface CellRef {
  projectId: number;
  taskId: number;
  date: string;
  isLeave: boolean;
}
interface Clip {
  from: CellRef;
  value: CellValue;
  /** Text put on the system clipboard; a paste with other text is treated as typed hours. */
  text: string;
  /** The system clipboard couldn't be written, so any paste uses this cell. */
  anyText: boolean;
}

const keyOf = (c: CellRef) => `${c.projectId}:${c.taskId}:${c.date}`;
const refOf = (target: EventTarget | null): CellRef | null => {
  const el = target instanceof HTMLElement ? target.closest<HTMLElement>('[data-date]') : null;
  if (!el?.dataset.date) return null;
  return { projectId: Number(el.dataset.project), taskId: Number(el.dataset.task), date: el.dataset.date, isLeave: el.dataset.leave === '1' };
};

/** Cells picked with Ctrl+click and the copied cell, for highlighting. */
const GridMarks = createContext<{ selected: Set<string>; copied: string | null }>({ selected: new Set(), copied: null });

/**
 * Wraps the time grid: arrows, Enter, Ctrl+D, and Ctrl+C / Ctrl+V like a spreadsheet.
 * Ctrl+click picks several cells; one Ctrl+V fills them all. Esc clears.
 */
export function GridArea({
  projects,
  days,
  setCell,
  handlers,
  children,
}: {
  projects: ProjectWeek[];
  days: string[];
  setCell: SetCell;
  handlers: GridHandlers;
  children: ReactNode;
}) {
  const [clip, setClip] = useState<Clip | null>(null);
  const [selected, setSelected] = useState<Map<string, CellRef>>(new Map());

  const copy = (from: CellRef) => {
    const project = projects.find((p) => p.projectId === from.projectId);
    if (!project) return;
    const value = getCell(project.cells, from.taskId, from.date);
    const next: Clip = { from, value, text: String(cellTotal(value)), anyText: !navigator.clipboard };
    setClip(next);
    navigator.clipboard?.writeText(next.text).catch(() => setClip({ ...next, anyText: true }));
  };

  const paste = (focused: CellRef, source: { value: CellValue; isLeave: boolean } | { hours: number }) => {
    const targets = new Map(selected).set(keyOf(focused), focused);
    for (const t of targets.values()) {
      const project = projects.find((p) => p.projectId === t.projectId);
      if (!project || !isEditable(project)) continue;
      // Same kind of row: the whole cell (split and descriptions). Work ↔ leave rows: hours only.
      const patch =
        'hours' in source ? typedHoursPatch(source.hours, t.isLeave)
        : source.isLeave === t.isLeave ? source.value
        : typedHoursPatch(cellTotal(source.value), t.isLeave);
      setCell(t.projectId, t.taskId, t.date, patch);
    }
    setSelected(new Map());
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const ref = refOf(e.target);
    const mod = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey;
    const k = e.key.toLowerCase();
    if (ref && mod && k === 'c') {
      e.preventDefault();
      copy(ref);
    } else if (ref && mod && k === 'v' && !(e.target instanceof HTMLInputElement)) {
      // Locked and split cells are buttons and get no paste event; use the copied cell.
      e.preventDefault();
      if (clip) paste(ref, { value: clip.value, isLeave: clip.from.isLeave });
    } else if (e.key === 'Escape' && (clip || selected.size)) {
      setClip(null);
      setSelected(new Map());
    } else {
      gridKeyDown(e, handlers, (el) => copyFromLeft(projects, days, el, setCell));
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLDivElement>) => {
    const ref = refOf(e.target);
    if (!ref) return;
    const text = e.clipboardData.getData('text/plain').trim();
    if (clip && (clip.anyText || text === clip.text)) {
      e.preventDefault();
      paste(ref, { value: clip.value, isLeave: clip.from.isLeave });
      return;
    }
    const hours = text ? parseHours(text) : null;
    if (hours !== null) {
      e.preventDefault();
      paste(ref, { hours });
    }
  };

  const onMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    const ref = refOf(e.target);
    if (ref && (e.ctrlKey || e.metaKey)) {
      e.preventDefault(); // keep focus where it is
      setSelected((m) => {
        const next = new Map(m);
        if (next.has(keyOf(ref))) next.delete(keyOf(ref));
        else next.set(keyOf(ref), ref);
        return next;
      });
    } else if (selected.size) setSelected(new Map());
  };

  return (
    <GridMarks.Provider value={{ selected: new Set(selected.keys()), copied: clip ? keyOf(clip.from) : null }}>
      <Stack gap="md" onKeyDown={onKeyDown} onPaste={onPaste} onMouseDown={onMouseDown}>
        {children}
      </Stack>
    </GridMarks.Provider>
  );
}

interface ProjectCardProps {
  project: ProjectWeek;
  days: string[];
  rowOffset: number;
  handlers: GridHandlers;
  collapsible?: boolean;
  defaultOpen?: boolean;
  extra?: ReactNode;
}

/** A project group: header with status, due date and route; one row per task. Holiday/Vacation fold until they hold hours. */
export function ProjectCard({ project, days, rowOffset, handlers, collapsible = true, defaultOpen = true, extra }: ProjectCardProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const editable = isEditable(project);
  const today = todayIso();
  const hasLeave = project.tasks.some((t) => t.isLeave);
  const leaveHasHours = project.tasks.some((t) => t.isLeave && rowTotal(project.cells, t.taskId) > 0);
  const visibleTasks = project.tasks.filter((t) => !t.isLeave || leaveOpen || leaveHasHours);
  const total = projectTotal(project.cells);

  return (
    <Card padding={0} id={`project-${project.projectId}`}>
      <Group justify="space-between" px="md" py="sm" wrap="nowrap" style={{ borderBottom: open ? '1px solid var(--tt-border)' : undefined }}>
        <Group gap="sm" wrap="wrap" style={{ minWidth: 0 }}>
          {collapsible && (
            <ActionIcon variant="subtle" color="gray" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? 'Collapse project' : 'Expand project'}>
              {open ? <IconChevronDown size={18} /> : <IconChevronRight size={18} />}
            </ActionIcon>
          )}
          <Text fw={600}>
            {project.customerName} · {project.projectName}
          </Text>
          <StatusBadge status={project.status} size="sm" />
          {!editable && <IconLock size={16} color="var(--tt-muted)" aria-label="Locked" />}
          <Text size="xs" c="dimmed">
            {editable
              ? `due ${fmtDate(project.dueDate)}${project.route.length ? ` · ${project.route.map((r) => r.name).join(' → ')}` : ' · no approver set'}`
              : project.status.nextApprover
                ? `with ${project.status.nextApprover}`
                : ''}
          </Text>
          {!editable && (
            <Anchor component={Link} to={`/time/${days[0]}/${project.projectId}`} size="xs">
              View details
            </Anchor>
          )}
        </Group>
        <Text fw={700} className="num">
          {fmtHours(total)}
        </Text>
      </Group>
      <Collapse in={open}>
        {project.status.status === 'rejected' && project.rejectComments && (
          <Alert color="red" variant="light" radius={0} title="Rejected" py="xs">
            {project.rejectComments}
          </Alert>
        )}
        {extra}
        <Table.ScrollContainer minWidth={680}>
          <Table verticalSpacing={2} horizontalSpacing="xs" layout="fixed">
            <Table.Thead>
              <Table.Tr>
                <Table.Th w={190}>Task</Table.Th>
                {days.map((d) => (
                  <Table.Th key={d} ta="center" bg={d === today ? 'var(--mantine-color-trax-light)' : isWeekend(d) ? 'var(--mantine-color-default-hover)' : undefined}>
                    <Text size="xs" fw={600} c={d === today ? 'anchor' : undefined}>
                      {fmtWeekday(d)} {fmtDom(d)}
                    </Text>
                  </Table.Th>
                ))}
                <Table.Th w={70} ta="right">
                  Total
                </Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {visibleTasks.map((t, i) => {
                const rTotal = rowTotal(project.cells, t.taskId);
                return (
                  <Table.Tr key={t.taskId}>
                    <Table.Td>
                      <Text size="sm" c={t.isLeave && !rTotal ? 'dimmed' : undefined} truncate title={t.description ?? t.name}>
                        {t.name}
                      </Text>
                    </Table.Td>
                    {days.map((d, col) => (
                      <Table.Td key={d} p={2} bg={d === today ? 'var(--mantine-color-trax-light)' : isWeekend(d) ? 'var(--mantine-color-default-hover)' : undefined}>
                        <CellInput
                          projectId={project.projectId}
                          taskId={t.taskId}
                          taskName={t.name}
                          date={d}
                          value={getCell(project.cells, t.taskId, d)}
                          isLeave={t.isLeave}
                          editable={editable}
                          row={rowOffset + i}
                          col={col}
                          handlers={handlers}
                        />
                      </Table.Td>
                    ))}
                    <Table.Td ta="right">
                      <Text size="sm" fw={600} className="num">
                        {rTotal ? fmtHours(rTotal) : '–'}
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
              {hasLeave && !leaveHasHours && (
                <Table.Tr>
                  <Table.Td colSpan={days.length + 2}>
                    <Anchor component="button" size="sm" onClick={() => setLeaveOpen((o) => !o)}>
                      {leaveOpen ? '▾' : '▸'} Holiday, Vacation
                    </Anchor>
                  </Table.Td>
                </Table.Tr>
              )}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Collapse>
      {project.allowsExpenses && <ExpenseRow project={project} weekStart={days[0]!} />}
    </Card>
  );
}

/** The week's expense report for this project: status, amount and a link, or a way to add one. */
function ExpenseRow({ project, weekStart }: { project: ProjectWeek; weekStart: string }) {
  const e = project.expense;
  return (
    <Group justify="space-between" px="md" py={8} wrap="nowrap" style={{ borderTop: '1px solid var(--tt-border)' }}>
      <Group gap="sm" wrap="wrap" style={{ minWidth: 0 }}>
        <Group gap={6} wrap="nowrap">
          <IconReceipt size={16} color="var(--tt-muted)" aria-hidden />
          <Text size="sm" fw={500}>
            Expenses
          </Text>
        </Group>
        {e ? (
          <>
            <StatusBadge status={e.status} size="sm" />
            <Text size="sm" fw={600} className="num">
              {fmtMoney(e.total, e.currency)}
            </Text>
            <Text size="xs" c="dimmed">
              {plural(e.lineCount, 'line')}
              {e.reimbursable > 0 && e.reimbursable !== e.total ? ` · ${fmtMoney(e.reimbursable, e.currency)} to reimburse` : ''}
            </Text>
          </>
        ) : (
          <Text size="sm" c="dimmed">
            None this week
          </Text>
        )}
      </Group>
      <Anchor
        component={Link}
        to={e ? `/expenses/${e.id}` : `/expenses/new?project=${project.projectId}&week=${weekStart}`}
        size="sm"
        style={{ whiteSpace: 'nowrap' }}
      >
        {e ? 'Open' : 'Add expenses'}
      </Anchor>
    </Group>
  );
}

/** Expense totals for the week, one per currency: "USD 180.00 · EUR 412.50". */
function expenseTotals(projects: ProjectWeek[]): string {
  const byCurrency = new Map<string, number>();
  for (const p of projects) if (p.expense) byCurrency.set(p.expense.currency, (byCurrency.get(p.expense.currency) ?? 0) + p.expense.total);
  return [...byCurrency].map(([currency, total]) => fmtMoney(total, currency)).join(' · ');
}

/** Footer: the real daily total across every project, and its billable / non-billable split. */
export function DayTotalsCard({ projects, days, title = 'Day total', lockedRows }: { projects: ProjectWeek[]; days: string[]; title?: string; lockedRows?: ProjectWeek[] }) {
  const totals = days.map((d) => projects.reduce((s, p) => s + dayTotal(p.cells, d), 0));
  const billable = days.map((d) => projects.reduce((s, p) => s + p.cells.filter((c) => c.date === d).reduce((t, c) => t + c.billable, 0), 0));
  const week = totals.reduce((s, v) => s + v, 0);
  const weekBillable = billable.reduce((s, v) => s + v, 0);
  return (
    <Card padding={0}>
      <Table.ScrollContainer minWidth={680}>
        <Table verticalSpacing={6} horizontalSpacing="xs" layout="fixed">
          <Table.Tbody>
            {lockedRows?.map((p) => (
              <Table.Tr key={p.projectId}>
                <Table.Td w={190}>
                  <Group gap={6} wrap="nowrap">
                    <IconLock size={14} color="var(--tt-muted)" />
                    <Text size="sm" c="dimmed" truncate>
                      {p.customerName} ({p.status.status === 'notStarted' ? 'not selected' : 'locked'})
                    </Text>
                  </Group>
                </Table.Td>
                {days.map((d) => (
                  <Table.Td key={d} ta="center">
                    <Text size="sm" c="dimmed" className="num">
                      {dayTotal(p.cells, d) ? fmtHours(dayTotal(p.cells, d)) : '·'}
                    </Text>
                  </Table.Td>
                ))}
                <Table.Td w={70} ta="right">
                  <Text size="sm" c="dimmed" className="num">
                    {fmtHours(projectTotal(p.cells))}
                  </Text>
                </Table.Td>
              </Table.Tr>
            ))}
            <Table.Tr>
              <Table.Td w={190}>
                <Text fw={700} size="sm">
                  {title}
                </Text>
              </Table.Td>
              {totals.map((t, i) => (
                <Table.Td key={days[i]} ta="center">
                  <Tooltip label={t > 24 ? 'A day can have at most 24 h' : `${fmtHours(billable[i]!)} billable · ${fmtHours(t - billable[i]!)} non-billable`}>
                    <Text fw={700} size="sm" className="num" c={t > 24 ? 'var(--tt-danger)' : undefined}>
                      {t ? fmtHours(t) : '·'}
                    </Text>
                  </Tooltip>
                </Table.Td>
              ))}
              <Table.Td w={70} ta="right">
                <Text fw={700} size="sm" className="num">
                  {fmtHours(week)}
                </Text>
              </Table.Td>
            </Table.Tr>
            <Table.Tr>
              <Table.Td>
                <Text size="xs" c="dimmed">
                  billable / non-billable
                </Text>
              </Table.Td>
              {totals.map((t, i) => (
                <Table.Td key={days[i]} ta="center">
                  <Text size="xs" c="dimmed" className="num">
                    {t ? `${fmtHours(billable[i]!)}/${fmtHours(t - billable[i]!)}` : '·'}
                  </Text>
                </Table.Td>
              ))}
              <Table.Td ta="right">
                <Text size="xs" c="dimmed" className="num">
                  {fmtHours(weekBillable)}/{fmtHours(week - weekBillable)}
                </Text>
              </Table.Td>
            </Table.Tr>
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Group px="md" py={8} gap="xl" style={{ borderTop: '1px solid var(--tt-border)' }}>
        <Text size="sm">
          Week total{' '}
          <Text span fw={700} className="num">
            {fmtHours(week)} h
          </Text>
        </Text>
        {expenseTotals(projects) && (
          <Group gap={6} wrap="nowrap">
            <IconReceipt size={16} color="var(--tt-muted)" aria-hidden />
            <Text size="sm">
              Expenses{' '}
              <Text span fw={700} className="num">
                {expenseTotals(projects)}
              </Text>
            </Text>
          </Group>
        )}
      </Group>
      <Group px="md" py={6} gap="lg" style={{ borderTop: '1px solid var(--tt-border)' }}>
        <Text size="xs" c="dimmed">
          ◥ Description
        </Text>
        <Group gap={4}>
          <Badge size="xs" circle color="orange" variant="filled">
            {' '}
          </Badge>
          <Text size="xs" c="dimmed">
            Non-billable
          </Text>
        </Group>
        <Text size="xs" c="dimmed">
          Enter: open · Arrows: move · Ctrl+C / Ctrl+V: copy and paste · Ctrl+click: select several
        </Text>
      </Group>
    </Card>
  );
}
