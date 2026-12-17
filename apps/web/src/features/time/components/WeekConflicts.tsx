import { Alert, Button, Card, Group, Stack, Table, Text } from '@mantine/core';
import { IconGitCompare } from '@tabler/icons-react';
import type { ProjectWeek, WeekView } from '@timetrax/shared';
import { useEffect, useState } from 'react';
import { ResponsiveSheet } from '@/components/ResponsiveSheet';
import { StatusBadge } from '@/components/StatusBadge';
import { ApiError } from '@/lib/api/client';
import { fmtDay, fmtHours } from '@/lib/format';
import { dayDifferences } from '../model/grid';
import type { WeekEditor } from '../useWeekEditor';

/** Hours that changed elsewhere while I edited (§7.4): a notice on the page and a sheet to choose per project. */
export function WeekConflicts({ editor }: { editor: WeekEditor }) {
  const ids = Object.keys(editor.conflicts).map(Number);
  const [opened, setOpened] = useState(false);
  const count = ids.length;

  // Open once when conflicts appear; the notice reopens it.
  useEffect(() => {
    if (count) setOpened(true);
  }, [count]);

  const theirs = editor.query.data;
  if (!count || !theirs) return null;

  return (
    <>
      <Alert color="orange" icon={<IconGitCompare size={18} />} mb="md" title={count === 1 ? '1 project changed elsewhere' : `${count} projects changed elsewhere`}>
        <Group justify="space-between" gap="sm">
          <Text size="sm">Note: these hours aren't saved until you choose.</Text>
          <Button size="xs" variant="light" color="orange" onClick={() => setOpened(true)}>
            Review
          </Button>
        </Group>
      </Alert>
      <ResponsiveSheet opened={opened} onClose={() => setOpened(false)} title="Changed elsewhere">
        <Stack>
          {ids.map((id) => {
            const project = theirs.projects.find((p) => p.projectId === id);
            return project ? <ConflictCard key={id} editor={editor} view={theirs} project={project} /> : null;
          })}
        </Stack>
      </ResponsiveSheet>
    </>
  );
}

function ConflictCard({ editor, view, project }: { editor: WeekEditor; view: WeekView; project: ProjectWeek }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reason = editor.conflicts[project.projectId];
  const mine = editor.drafts[project.projectId] ?? [];
  const diffs = dayDifferences(mine, project.cells, view.days);

  const run = (label: string, action: () => Promise<void>) => async () => {
    setBusy(label);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't do that. Try again.");
    } finally {
      setBusy(null);
    }
  };
  const keep = run('keep', () => editor.resolve.keepMine(project.projectId));
  const recall = run('recall', () => editor.resolve.recallAndKeepMine(project.projectId));
  const drop = run('drop', () => editor.resolve.useTheirs(project.projectId));

  return (
    <Card withBorder p="sm" role="group" aria-label={project.projectName}>
      <Group justify="space-between" mb={4} wrap="nowrap">
        <Text fw={600}>{project.projectName}</Text>
        <StatusBadge status={project.status} size="sm" />
      </Group>
      <Text size="sm" c="dimmed" mb="xs">
        {reason === 'locked' ? "Note: submitted since your edits, so they weren't saved." : 'Note: changed on another device or in classic Timetrax.'}
      </Text>
      {diffs.length > 0 && (
        <Table withRowBorders={false} verticalSpacing={2} mb="xs" fz="sm">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Day</Table.Th>
              <Table.Th ta="right">Mine</Table.Th>
              <Table.Th ta="right">Theirs</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {diffs.map((d) => (
              <Table.Tr key={d.date}>
                <Table.Td>{fmtDay(d.date)}</Table.Td>
                <Table.Td ta="right">{d.detailsDiffer ? `${fmtHours(d.mine)} h *` : `${fmtHours(d.mine)} h`}</Table.Td>
                <Table.Td ta="right">{fmtHours(d.theirs)} h</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
      {diffs.some((d) => d.detailsDiffer) && (
        <Text size="xs" c="dimmed" mb="xs">
          * Same hours, different tasks or descriptions.
        </Text>
      )}
      {error && (
        <Text size="sm" c="var(--tt-danger)" mb="xs">
          {error}
        </Text>
      )}
      <Group gap="xs">
        {reason === 'changed' && (
          <Button size="xs" onClick={() => void keep()} loading={busy === 'keep'} disabled={!!busy}>
            Keep mine
          </Button>
        )}
        {reason === 'locked' && project.allowedActions.includes('recall') && (
          <Button size="xs" onClick={() => void recall()} loading={busy === 'recall'} disabled={!!busy}>
            Recall and keep mine
          </Button>
        )}
        <Button size="xs" variant="default" onClick={() => void drop()} loading={busy === 'drop'} disabled={!!busy}>
          {reason === 'changed' ? 'Use theirs' : 'Discard mine'}
        </Button>
      </Group>
    </Card>
  );
}
