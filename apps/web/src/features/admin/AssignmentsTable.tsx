import { ActionIcon, Badge, Button, Card, Group, Menu, Select, Stack, Table, Text, TextInput, Tooltip } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconDots, IconPlus } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Assignment, assignment, todayIso } from '@timetrax/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ResponsiveSheet } from '@/components/ResponsiveSheet';
import { api, errorText, fieldError } from '@/lib/api/client';
import { fmtDay } from '@/lib/format';
import { useIsPhone } from '@/lib/responsive';

interface Option {
  value: string;
  label: string;
}

interface Props {
  rows: Assignment[];
  /** "user": rows are one person's projects; "project": rows are one project's people. */
  mode: 'user' | 'project';
  /** The fixed side of new rows: the user id or the project id. */
  owner: string | number;
  /** Choices for the other side (active projects or active people), minus those already assigned. */
  options: Option[];
  disabled?: string;
}

const range = (a: Assignment) => `${a.from ? fmtDay(a.from) : 'Open start'} – ${a.to ? fmtDay(a.to) : 'no end'}`;

/** I3 Projects tab and I6 Team tab: assign, change dates, end today, remove when unused. */
export function AssignmentsTable({ rows, mode, owner, options, disabled }: Props) {
  const phone = useIsPhone();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Assignment | 'new' | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin'] });
  const keyOf = (a: Assignment) => `/admin/assignments/${a.projectId}/${encodeURIComponent(a.resourceId)}`;

  const end = useMutation({
    mutationFn: (a: Assignment) => api(keyOf(a), { method: 'PUT', body: { from: a.from, to: todayIso() }, schema: assignment }),
    onSuccess: (a) => {
      void refresh();
      notifications.show({ message: `${a.resourceName} ends on ${a.projectName} today.` });
    },
    onError: (e) => notifications.show({ color: 'red', message: errorText(e) }),
  });
  const remove = useMutation({
    mutationFn: (a: Assignment) => api<void>(keyOf(a), { method: 'DELETE' }),
    onSuccess: (_, a) => {
      void refresh();
      notifications.show({ message: `Removed ${a.resourceName} from ${a.projectName}.` });
    },
    onError: (e) => notifications.show({ color: 'red', message: errorText(e) }),
  });

  const title = (a: Assignment) =>
    mode === 'user' ? (
      <Link to={`/admin/projects/${a.projectId}/team`}>
        {a.customerName} · {a.projectName}
      </Link>
    ) : (
      <Link to={`/admin/users/${encodeURIComponent(a.resourceId)}`}>{a.resourceName}</Link>
    );
  const actions = (a: Assignment) => (
    <Menu position="bottom-end">
      <Menu.Target>
        <ActionIcon variant="subtle" color="gray" aria-label="Assignment actions">
          <IconDots size={16} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item onClick={() => setEditing(a)}>Change dates</Menu.Item>
        {a.current && <Menu.Item onClick={() => end.mutate(a)}>End today</Menu.Item>}
        <Menu.Item color="red" disabled={a.hasTime} onClick={() => remove.mutate(a)} title={a.hasTime ? 'Has timesheets or expenses; end it instead' : undefined}>
          Remove
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );

  return (
    <Stack>
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          {mode === 'user' ? 'Projects this person can log time on.' : 'People who can log time on this project.'}
        </Text>
        <Tooltip label={disabled} disabled={!disabled}>
          <Button leftSection={<IconPlus size={16} />} onClick={() => setEditing('new')} disabled={!!disabled || !options.length}>
            {mode === 'user' ? 'Assign to project' : 'Add person'}
          </Button>
        </Tooltip>
      </Group>
      {!rows.length ? (
        <Card>
          <Text size="sm" c="dimmed">
            {mode === 'user' ? "Not on any project yet, so they can't log time." : 'Nobody is on this project yet.'}
          </Text>
        </Card>
      ) : phone ? (
        <Stack gap="xs">
          {rows.map((a) => (
            <Card key={`${a.projectId}:${a.resourceId}`} padding="sm">
              <Group justify="space-between" wrap="nowrap">
                <Text fw={600} size="sm">
                  {title(a)}
                </Text>
                {actions(a)}
              </Group>
              <Text size="xs" c="dimmed">
                {range(a)} {a.current ? '' : '· ended'}
              </Text>
            </Card>
          ))}
        </Stack>
      ) : (
        <Card padding={0}>
          <Table verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{mode === 'user' ? 'Project' : 'Person'}</Table.Th>
                <Table.Th>From</Table.Th>
                <Table.Th>To</Table.Th>
                <Table.Th>State</Table.Th>
                <Table.Th w={40} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((a) => (
                <Table.Tr key={`${a.projectId}:${a.resourceId}`}>
                  <Table.Td>{title(a)}</Table.Td>
                  <Table.Td>{a.from ? fmtDay(a.from) : '—'}</Table.Td>
                  <Table.Td>{a.to ? fmtDay(a.to) : 'No end'}</Table.Td>
                  <Table.Td>
                    <Badge color={a.current ? 'green' : 'gray'} variant="light" tt="none">
                      {a.current ? 'Current' : a.from && a.from > todayIso() ? 'Starts later' : 'Ended'}
                    </Badge>
                  </Table.Td>
                  <Table.Td>{actions(a)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Card>
      )}
      <AssignmentSheet editing={editing} mode={mode} owner={owner} options={options} onClose={() => setEditing(null)} onSaved={() => void refresh()} />
    </Stack>
  );
}

function AssignmentSheet({
  editing,
  mode,
  owner,
  options,
  onClose,
  onSaved,
}: {
  editing: Assignment | 'new' | null;
  mode: Props['mode'];
  owner: Props['owner'];
  options: Option[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const existing = editing && editing !== 'new' ? editing : null;
  const [other, setOther] = useState<string | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [openedFor, setOpenedFor] = useState<typeof editing>(null);
  if (editing !== openedFor) {
    setOpenedFor(editing);
    setOther(null);
    setFrom(existing ? (existing.from ?? '') : todayIso());
    setTo(existing?.to ?? '');
  }

  const save = useMutation({
    mutationFn: () => {
      const dates = { from: from || null, to: to || null };
      if (existing) {
        return api(`/admin/assignments/${existing.projectId}/${encodeURIComponent(existing.resourceId)}`, { method: 'PUT', body: dates, schema: assignment });
      }
      const body = mode === 'user' ? { resourceId: owner, projectId: Number(other), ...dates } : { resourceId: other, projectId: owner, ...dates };
      return api('/admin/assignments', { method: 'POST', body, schema: assignment });
    },
    onSuccess: (a) => {
      onSaved();
      notifications.show({ message: existing ? 'Dates saved.' : `${a.resourceName} is on ${a.projectName}.` });
      onClose();
    },
  });

  const label = mode === 'user' ? 'Project' : 'Person';
  return (
    <ResponsiveSheet
      opened={!!editing}
      onClose={onClose}
      title={existing ? `${existing.resourceName} · ${existing.projectName}` : mode === 'user' ? 'Assign to project' : 'Add person'}
      size="md"
    >
      <Stack>
        {!existing && <Select label={label} placeholder={`Choose a ${label.toLowerCase()}`} data={options} value={other} onChange={setOther} searchable data-autofocus />}
        <Group grow>
          <TextInput type="date" label="From" value={from} onChange={(e) => setFrom(e.currentTarget.value)} />
          <TextInput type="date" label="To" description="Leave empty for no end" value={to} onChange={(e) => setTo(e.currentTarget.value)} error={fieldError(save.error, 'to')} />
        </Group>
        {save.error && !fieldError(save.error, 'to') && (
          <Text size="sm" c="red">
            {errorText(save.error)}
          </Text>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!existing && !other}>
            {existing ? 'Save dates' : 'Assign'}
          </Button>
        </Group>
      </Stack>
    </ResponsiveSheet>
  );
}
