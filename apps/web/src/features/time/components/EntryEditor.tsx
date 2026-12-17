import { Anchor, Button, Checkbox, Group, Select, Stack, Text, Textarea } from '@mantine/core';
import { DESCRIPTION_MAX, MAX_DAY_HOURS, WeekView } from '@timetrax/shared';
import { useEffect, useMemo, useState } from 'react';
import { HoursInput, HoursQuickPick } from '@/components/HoursInput';
import { ResponsiveSheet } from '@/components/ResponsiveSheet';
import { fmtDayLong, fmtHours, fmtWeekday } from '@/lib/format';
import {
  cellTotal,
  CellValue,
  dayTotals,
  EMPTY_CELL,
  getCell,
  isEditable,
  lastDescription,
} from '../model/grid';

export interface EntryTarget {
  /** Missing in "Add time" mode: the person picks project and task first. */
  projectId?: number;
  taskId?: number;
  date: string;
}

interface Props {
  view: WeekView;
  target: EntryTarget;
  onApply: (projectId: number, taskId: number, updates: { date: string; value: CellValue }[]) => void;
  onClose: () => void;
}

/** C3: one task on one day; billable and non-billable parts each with a description. */
export function EntryEditor({ view, target, onApply, onClose }: Props) {
  const editable = view.projects.filter(isEditable);
  const [projectId, setProjectId] = useState<number | undefined>(target.projectId ?? (editable.length === 1 ? editable[0]!.projectId : undefined));
  const [taskId, setTaskId] = useState<number | undefined>(target.taskId);
  const project = view.projects.find((p) => p.projectId === projectId);
  const task = project?.tasks.find((t) => t.taskId === taskId);
  const original = project && taskId ? getCell(project.cells, taskId, target.date) : EMPTY_CELL;
  const [value, setValue] = useState<CellValue>(original);
  const [showNonBillable, setShowNonBillable] = useState(original.nonBillable > 0 || !!original.nonBillableDescription);
  const [copyDays, setCopyDays] = useState<string[]>([]);
  const readOnly = !!project && !isEditable(project);

  useEffect(() => {
    setValue(original);
    setShowNonBillable(original.nonBillable > 0 || !!original.nonBillableDescription);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, taskId, target.date]);

  const otherHours = useMemo(() => {
    const totals = dayTotals(view.projects, view.days);
    return (totals[target.date] ?? 0) - cellTotal(original);
  }, [view, target.date, original]);
  const dayTotal = otherHours + cellTotal(value);
  const overLimit = dayTotal > MAX_DAY_HOURS;
  const last = project && taskId ? lastDescription(project.cells, taskId, target.date) : null;
  const leave = !!task?.isLeave;

  const apply = () => {
    if (!projectId || !taskId) return;
    const updates = [target.date, ...copyDays].map((date) => ({ date, value }));
    onApply(projectId, taskId, updates);
    onClose();
  };

  return (
    <Stack gap="md">
      {target.projectId === undefined ? (
        <>
          <Select
            label="Project"
            placeholder="Choose a project"
            data={editable.map((p) => ({ value: String(p.projectId), label: `${p.customerName} · ${p.projectName}` }))}
            value={projectId ? String(projectId) : null}
            onChange={(v) => {
              setProjectId(v ? Number(v) : undefined);
              setTaskId(undefined);
            }}
            searchable
            size="md"
          />
          <Select
            label="Task"
            placeholder={project ? 'Choose a task' : 'Choose a project first'}
            disabled={!project}
            data={(project?.tasks ?? []).map((t) => ({ value: String(t.taskId), label: t.name }))}
            value={taskId ? String(taskId) : null}
            onChange={(v) => setTaskId(v ? Number(v) : undefined)}
            searchable
            size="md"
          />
        </>
      ) : (
        <div>
          <Text fw={600}>
            {task?.name} · {project?.customerName}
          </Text>
          <Text size="sm" c="dimmed">
            {fmtDayLong(target.date)}
          </Text>
        </div>
      )}

      {project && task && (
        <>
          <Stack gap={6}>
            <Text size="sm" fw={600}>
              {leave ? 'Hours' : 'Billable hours'}
            </Text>
            <HoursInput
              value={leave ? value.nonBillable : value.billable}
              onChange={(h) => setValue((v) => (leave ? { ...v, nonBillable: h, billable: 0 } : { ...v, billable: h }))}
              disabled={readOnly}
              autoFocus
              ariaLabel={leave ? 'Hours' : 'Billable hours'}
            />
            <HoursQuickPick
              value={leave ? value.nonBillable : value.billable}
              onPick={(h) => setValue((v) => (leave ? { ...v, nonBillable: h, billable: 0 } : { ...v, billable: h }))}
              disabled={readOnly}
            />
          </Stack>

          {!leave && (
            <Textarea
              label="Description"
              description={
                last && !readOnly ? (
                  <Anchor component="button" type="button" size="xs" onClick={() => setValue((v) => ({ ...v, billableDescription: last }))}>
                    Use last: “{last.length > 40 ? `${last.slice(0, 40)}…` : last}”
                  </Anchor>
                ) : undefined
              }
              placeholder="Description"
              value={value.billableDescription}
              onChange={(e) => {
                const text = e.currentTarget.value;
                setValue((v) => ({ ...v, billableDescription: text }));
              }}
              maxLength={DESCRIPTION_MAX}
              autosize
              minRows={2}
              readOnly={readOnly}
              inputWrapperOrder={['label', 'description', 'input', 'error']}
            />
          )}
          {!leave && (
            <Text size="xs" c="dimmed" ta="right" mt={-10}>
              {value.billableDescription.length} / {DESCRIPTION_MAX}
            </Text>
          )}

          {!leave &&
            (showNonBillable ? (
              <Stack gap={6}>
                <Text size="sm" fw={600}>
                  Non-billable hours
                </Text>
                <HoursInput value={value.nonBillable} onChange={(h) => setValue((v) => ({ ...v, nonBillable: h }))} disabled={readOnly} ariaLabel="Non-billable hours" />
                <Textarea
                  label="Non-billable description"
                  value={value.nonBillableDescription}
                  onChange={(e) => {
                    const text = e.currentTarget.value;
                    setValue((v) => ({ ...v, nonBillableDescription: text }));
                  }}
                  maxLength={DESCRIPTION_MAX}
                  autosize
                  minRows={2}
                  readOnly={readOnly}
                />
              </Stack>
            ) : (
              !readOnly && (
                <Anchor component="button" type="button" size="sm" onClick={() => setShowNonBillable(true)} ta="left">
                  + Add non-billable hours
                </Anchor>
              )
            ))}

          <Group justify="space-between">
            <Text fw={600}>Total {fmtHours(cellTotal(value))} h</Text>
            <Text size="sm" c={overLimit ? 'var(--tt-danger)' : 'dimmed'}>
              {overLimit
                ? `Day total ${fmtHours(dayTotal)} h exceeds the ${MAX_DAY_HOURS} h limit.`
                : `Day total ${fmtHours(dayTotal)} h`}
            </Text>
          </Group>

          {!readOnly && (
            <Checkbox.Group label="Copy to" value={copyDays} onChange={setCopyDays}>
              <Group gap="xs" mt={6}>
                {view.days
                  .filter((d) => d !== target.date)
                  .map((d) => (
                    <Checkbox key={d} value={d} label={fmtWeekday(d)} />
                  ))}
              </Group>
            </Checkbox.Group>
          )}
        </>
      )}

      <Group justify="space-between" mt="xs">
        {!readOnly && project && task && (original !== EMPTY_CELL || target.projectId !== undefined) ? (
          <Button
            variant="subtle"
            color="red"
            onClick={() => {
              onApply(projectId!, taskId!, [{ date: target.date, value: EMPTY_CELL }]);
              onClose();
            }}
          >
            Clear
          </Button>
        ) : (
          <span />
        )}
        <Group gap="xs">
          <Button variant="default" onClick={onClose}>
            {readOnly ? 'Close' : 'Cancel'}
          </Button>
          {!readOnly && (
            <Button onClick={apply} disabled={!project || !task || overLimit}>
              {target.projectId === undefined ? 'Add' : 'Done'}
            </Button>
          )}
        </Group>
      </Group>
    </Stack>
  );
}

export function EntrySheet({ target, ...rest }: Omit<Props, 'target'> & { target: EntryTarget | null }) {
  return (
    <ResponsiveSheet opened={!!target} onClose={rest.onClose} title={target?.projectId === undefined ? 'Add time' : 'Hours and description'} size="md">
      {target && <EntryEditor key={`${target.projectId}:${target.taskId}:${target.date}`} target={target} {...rest} />}
    </ResponsiveSheet>
  );
}
