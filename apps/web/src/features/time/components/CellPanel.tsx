import { Anchor, Card, Divider, Group, NumberInput, Stack, Text, Textarea, UnstyledButton } from '@mantine/core';
import { DESCRIPTION_MAX, ProjectWeek } from '@timetrax/shared';
import { useState } from 'react';
import { fmtDayLong, fmtHours, fmtWeekday } from '@/lib/format';
import { cellTotal, CellValue, getCell, isEditable, lastDescription } from '../model/grid';
import type { EntryTarget } from './EntryEditor';

interface Props {
  projects: ProjectWeek[];
  days: string[];
  target: EntryTarget | null;
  onSelect: (t: EntryTarget) => void;
  onChange: (projectId: number, taskId: number, date: string, patch: Partial<CellValue>) => void;
}

/** Desktop side panel: the clicked cell's description (and non-billable part), edited in place (NF-42). */
export function CellPanel({ projects, days, target, onSelect, onChange }: Props) {
  const project = projects.find((p) => p.projectId === target?.projectId) ?? projects[0];
  const task = project?.tasks.find((t) => t.taskId === target?.taskId);

  return (
    <Card>
      {project && task && target ? (
        <CellEditor key={`${project.projectId}:${task.taskId}:${target.date}`} project={project} taskId={task.taskId} date={target.date} onChange={onChange} />
      ) : (
        <Text size="sm" c="dimmed">
          Click a time in the grid to add or read its description here.
        </Text>
      )}
      {project && (
        <>
          <Divider my="md" />
          <WeekDescriptions project={project} days={days} selected={target} onSelect={onSelect} />
        </>
      )}
    </Card>
  );
}

function CellEditor({ project, taskId, date, onChange }: { project: ProjectWeek; taskId: number; date: string; onChange: Props['onChange'] }) {
  const task = project.tasks.find((t) => t.taskId === taskId)!;
  const cell = getCell(project.cells, taskId, date);
  const editable = isEditable(project);
  const [showNonBillable, setShowNonBillable] = useState(cell.nonBillable > 0 || !!cell.nonBillableDescription);
  const last = lastDescription(project.cells, taskId, date);
  const set = (patch: Partial<CellValue>) => onChange(project.projectId, taskId, date, patch);

  return (
    <Stack gap="sm">
      <div>
        <Group justify="space-between" wrap="nowrap" align="flex-start">
          <Text fw={600}>{task.name}</Text>
          <Text fw={700} className="num">
            {fmtHours(cellTotal(cell))} h
          </Text>
        </Group>
        <Text size="xs" c="dimmed">
          {fmtDayLong(date)} · {project.customerName}
        </Text>
      </div>

      {task.isLeave ? (
        <Text size="sm" c="dimmed">
          Holiday and vacation hours don't need a description.
        </Text>
      ) : !editable ? (
        <>
          <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
            {cell.billableDescription || <Text span c="dimmed">No description</Text>}
          </Text>
          {cell.nonBillable > 0 && (
            <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
              <b>Non-billable {fmtHours(cell.nonBillable)} h:</b> {cell.nonBillableDescription || '—'}
            </Text>
          )}
        </>
      ) : (
        <>
          <Textarea
            label="Description"
            placeholder="What did you work on?"
            value={cell.billableDescription}
            onChange={(e) => set({ billableDescription: e.currentTarget.value })}
            maxLength={DESCRIPTION_MAX}
            autosize
            minRows={3}
            maxRows={8}
            description={`${cell.billableDescription.length}/${DESCRIPTION_MAX}`}
            inputWrapperOrder={['label', 'input', 'description']}
          />
          {!cell.billableDescription && last && (
            <Anchor component="button" size="xs" ta="left" onClick={() => set({ billableDescription: last })}>
              Use last: “{last.length > 60 ? `${last.slice(0, 60)}…` : last}”
            </Anchor>
          )}
          {showNonBillable ? (
            <Stack gap={6}>
              <NumberInput
                label="Non-billable hours"
                value={cell.nonBillable || ''}
                onChange={(v) => set({ nonBillable: Math.min(24, Math.max(0, Number(v) || 0)) })}
                decimalScale={2}
                allowNegative={false}
                hideControls
                inputMode="decimal"
                w={140}
              />
              <Textarea
                placeholder="What was the non-billable time for?"
                value={cell.nonBillableDescription}
                onChange={(e) => set({ nonBillableDescription: e.currentTarget.value })}
                maxLength={DESCRIPTION_MAX}
                autosize
                minRows={2}
                maxRows={6}
              />
            </Stack>
          ) : (
            <Anchor component="button" size="xs" ta="left" onClick={() => setShowNonBillable(true)}>
              + Add non-billable hours
            </Anchor>
          )}
        </>
      )}
    </Stack>
  );
}

/** The project's entries this week; click one to edit it above. */
function WeekDescriptions({ project, days, selected, onSelect }: { project: ProjectWeek; days: string[]; selected: EntryTarget | null; onSelect: (t: EntryTarget) => void }) {
  const entries = days.flatMap((d) =>
    project.cells
      .filter((c) => c.date === d && cellTotal(c) > 0)
      .map((c) => ({ c, task: project.tasks.find((t) => t.taskId === c.taskId) }))
      .filter(({ task }) => task && !task.isLeave),
  );
  return (
    <>
      <Text size="xs" fw={700} c="dimmed" tt="uppercase" mb={6}>
        This week · {project.customerName}
      </Text>
      {!entries.length && (
        <Text size="sm" c="dimmed">
          No hours yet.
        </Text>
      )}
      <Stack gap={8}>
        {entries.map(({ c, task }) => {
          const active = selected?.projectId === project.projectId && selected.taskId === c.taskId && selected.date === c.date;
          const desc = c.billableDescription || c.nonBillableDescription;
          return (
            <UnstyledButton
              key={`${c.taskId}:${c.date}`}
              onClick={() => onSelect({ projectId: project.projectId, taskId: c.taskId, date: c.date })}
              p={6}
              style={{ borderRadius: 6, background: active ? 'var(--mantine-color-trax-light)' : undefined }}
            >
              <Text size="xs" c="dimmed">
                {fmtWeekday(c.date)} · {task!.name} · {fmtHours(cellTotal(c))} h
              </Text>
              <Text size="sm" lineClamp={2} c={desc ? undefined : isEditable(project) ? 'anchor' : 'dimmed'}>
                {desc || (isEditable(project) ? 'Add a description' : 'No description')}
              </Text>
            </UnstyledButton>
          );
        })}
      </Stack>
    </>
  );
}
