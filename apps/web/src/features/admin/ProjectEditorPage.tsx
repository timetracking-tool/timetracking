import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Grid,
  Group,
  Select,
  Stack,
  Switch,
  Table,
  Tabs,
  Text,
  Textarea,
  TextInput,
  ThemeIcon,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconArrowDown, IconArrowUp, IconCheck, IconCircleDashed, IconLock, IconPencil, IconPlus, IconTrash, IconX } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminUser, customerOption, ProjectDetail, projectDetail, ProjectTask } from '@timetrax/shared';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { z } from 'zod';
import { PageHeader } from '@/components/PageHeader';
import { ResponsiveSheet } from '@/components/ResponsiveSheet';
import { SaveBar } from '@/components/SaveBar';
import { ErrorState, LoadingState } from '@/components/States';
import { api, errorText, fieldError } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { plural } from '@/lib/format';
import { AssignmentsTable } from './AssignmentsTable';

interface OverviewForm {
  name: string;
  customerId: string;
  description: string;
  startDate: string;
  endDate: string;
  managerId: string;
  expensesAllowed: boolean;
  statusReportRequired: boolean;
}

const BLANK: OverviewForm = { name: '', customerId: '', description: '', startDate: '', endDate: '', managerId: '', expensesAllowed: false, statusReportRequired: false };

const formOf = (p: ProjectDetail): OverviewForm => ({
  name: p.name,
  customerId: String(p.customerId),
  description: p.description ?? '',
  startDate: p.startDate ?? '',
  endDate: p.endDate ?? '',
  managerId: p.managerId ?? '',
  expensesAllowed: p.expensesAllowed,
  statusReportRequired: p.statusReportRequired,
});

const useUsers = () => useQuery({ queryKey: keys.admin.users, queryFn: () => api('/admin/users', { schema: z.array(adminUser) }) });

/** I6: one project with Overview, Tasks, Team and Approvals tabs. */
export function ProjectEditorPage() {
  const { id } = useParams();
  const projectId = Number(id);
  const detail = useQuery({
    queryKey: keys.admin.project(projectId),
    queryFn: () => api(`/admin/projects/${projectId}`, { schema: projectDetail }),
    enabled: !!id,
  });
  if (id && detail.isPending) return <LoadingState />;
  if (id && detail.isError) return <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />;
  return <ProjectScreen key={id ?? 'new'} project={detail.data} />;
}

function ProjectScreen({ project }: { project?: ProjectDetail }) {
  const navigate = useNavigate();
  const { tab = 'overview' } = useParams();
  const users = useUsers();
  const setTab = (t: string | null) => project && navigate(`/admin/projects/${project.projectId}${t === 'overview' ? '' : `/${t}`}`, { replace: true });

  if (!project) {
    return (
      <>
        <PageHeader title="Add project" subtitle="Holiday and Vacation tasks are added for you." back="/admin/projects" />
        <Overview />
      </>
    );
  }
  const onTeam = new Set(project.team.map((a) => a.resourceId));
  const people = (users.data ?? []).filter((u) => u.active && !onTeam.has(u.userId)).map((u) => ({ value: u.userId, label: u.name }));

  return (
    <>
      <PageHeader
        title={project.name}
        subtitle={project.customerName}
        badge={
          <Badge color={project.active ? 'green' : 'gray'} variant="light" tt="none">
            {project.active ? 'Active' : 'Archived'}
          </Badge>
        }
        back="/admin/projects"
      />
      <Tabs value={tab} onChange={setTab}>
        <Tabs.List mb="md">
          <Tabs.Tab value="overview">Overview</Tabs.Tab>
          <Tabs.Tab value="tasks">Tasks · {project.tasks.length}</Tabs.Tab>
          <Tabs.Tab value="team">Team · {project.team.filter((a) => a.current).length}</Tabs.Tab>
          <Tabs.Tab value="approvals" rightSection={!project.routes.timesheet.length ? <Badge size="xs" color="red" circle>!</Badge> : undefined}>
            Approvals
          </Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="overview">
          <Overview project={project} />
        </Tabs.Panel>
        <Tabs.Panel value="tasks">
          <TasksTab project={project} />
        </Tabs.Panel>
        <Tabs.Panel value="team">
          <AssignmentsTable rows={project.team} mode="project" owner={project.projectId} options={people} disabled={project.active ? undefined : 'Restore the project first'} />
        </Tabs.Panel>
        <Tabs.Panel value="approvals">
          <ApprovalsTab key={JSON.stringify(project.routes)} project={project} />
        </Tabs.Panel>
      </Tabs>
    </>
  );
}

/** Applies a ProjectDetail returned by any project mutation. */
function useApplyProject() {
  const qc = useQueryClient();
  return (p: ProjectDetail) => {
    qc.setQueryData(keys.admin.project(p.projectId), p);
    void qc.invalidateQueries({ queryKey: keys.admin.projects });
    void qc.invalidateQueries({ queryKey: keys.admin.home });
  };
}

function Overview({ project }: { project?: ProjectDetail }) {
  const navigate = useNavigate();
  const apply = useApplyProject();
  const users = useUsers();
  const customers = useQuery({ queryKey: keys.admin.customers, queryFn: () => api('/admin/customers', { schema: z.array(customerOption) }) });
  const initial = project ? formOf(project) : BLANK;
  const [form, setForm] = useState<OverviewForm>(initial);
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  const set = <K extends keyof OverviewForm>(k: K, v: OverviewForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: form.name,
        customerId: Number(form.customerId),
        description: form.description.trim() || null,
        startDate: form.startDate || null,
        endDate: form.endDate || null,
        managerId: form.managerId || null,
        expensesAllowed: form.expensesAllowed,
        statusReportRequired: form.statusReportRequired,
      };
      return project
        ? api(`/admin/projects/${project.projectId}`, { method: 'PUT', body, schema: projectDetail })
        : api('/admin/projects', { method: 'POST', body, schema: projectDetail });
    },
    onSuccess: (p) => {
      apply(p);
      if (project) {
        setForm(formOf(p));
        notifications.show({ message: 'Saved.' });
      } else {
        notifications.show({ color: 'green', message: `${p.name} created. Add tasks, people and approvers next.` });
        navigate(`/admin/projects/${p.projectId}/tasks`, { replace: true });
      }
    },
  });
  const err = (path: string) => fieldError(save.error, path);
  const managers = (users.data ?? []).filter((u) => u.active).map((u) => ({ value: u.userId, label: u.name }));
  const customerData = (customers.data ?? []).filter((c) => c.active || String(c.id) === form.customerId).map((c) => ({ value: String(c.id), label: c.name }));

  return (
    <>
      {save.error && !save.error.message.startsWith('Some values') && (
        <Alert color="red" mb="md">
          {errorText(save.error)}
        </Alert>
      )}
      <Grid gutter="md">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <Stack>
            <Card>
              <Text fw={600} mb="sm">
                Basics
              </Text>
              <Stack gap="sm">
                <Select label="Customer" placeholder="Choose a customer" data={customerData} value={form.customerId || null} onChange={(v) => set('customerId', v ?? '')} searchable withAsterisk error={err('customerId')} />
                <TextInput label="Project name" value={form.name} onChange={(e) => set('name', e.currentTarget.value)} maxLength={50} withAsterisk error={err('name')} />
                <Textarea label="Description" value={form.description} onChange={(e) => set('description', e.currentTarget.value)} maxLength={5000} autosize minRows={2} />
              </Stack>
            </Card>
            <Card>
              <Text fw={600} mb="sm">
                Dates and people
              </Text>
              <Stack gap="sm">
                <Group grow>
                  <TextInput type="date" label="Start date" value={form.startDate} onChange={(e) => set('startDate', e.currentTarget.value)} />
                  <TextInput type="date" label="End date" description="Leave empty if open-ended" value={form.endDate} onChange={(e) => set('endDate', e.currentTarget.value)} error={err('endDate')} />
                </Group>
                <Select label="Project manager" placeholder="None" data={managers} value={form.managerId || null} onChange={(v) => set('managerId', v ?? '')} searchable clearable />
              </Stack>
            </Card>
            <Card>
              <Text fw={600} mb="sm">
                Timesheet settings
              </Text>
              <Stack gap="sm">
                <Switch label="Expenses allowed" description="People can file expense reports on this project." checked={form.expensesAllowed} onChange={(e) => set('expensesAllowed', e.currentTarget.checked)} />
                <Switch
                  label="Weekly status report required"
                  description="Each person on the project writes a short update every week."
                  checked={form.statusReportRequired}
                  onChange={(e) => set('statusReportRequired', e.currentTarget.checked)}
                />
              </Stack>
            </Card>
          </Stack>
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 4 }}>
          <Stack>
            <Checklist project={project} />
            {project && <ArchiveCard project={project} />}
          </Stack>
        </Grid.Col>
      </Grid>
      <SaveBar
        visible={dirty || !project}
        onSave={() => save.mutate()}
        onDiscard={project ? () => setForm(initial) : () => navigate('/admin/projects')}
        saving={save.isPending}
        saveLabel={project ? 'Save' : 'Create project'}
        disabled={!form.name.trim() || !form.customerId}
      />
    </>
  );
}

/** Setup checklist: what's still needed before people can log and submit time. */
function Checklist({ project }: { project?: ProjectDetail }) {
  const navigate = useNavigate();
  const work = project?.tasks.filter((t) => !t.isLeave).length ?? 0;
  const team = project?.team.filter((a) => a.current).length ?? 0;
  const items = [
    { done: !!project, label: 'Overview', text: project ? 'Saved' : 'Name and customer first', tab: '' },
    { done: work > 0, label: 'Tasks', text: work ? plural(work, 'task') + ' + Holiday, Vacation' : 'Add at least one task to log time against', tab: 'tasks' },
    { done: team > 0, label: 'Team', text: team ? plural(team, 'person', 'people') : "Nobody can log time until people are assigned", tab: 'team' },
    {
      done: !!project?.routes.timesheet.length,
      label: 'Approvals',
      text: project?.routes.timesheet.length ? plural(project.routes.timesheet.length, 'approver') : 'Needed before anyone can submit',
      tab: 'approvals',
    },
  ];
  return (
    <Card>
      <Text fw={600} mb="sm">
        Setup
      </Text>
      <Stack gap="sm">
        {items.map((i) => (
          <Group key={i.label} gap="sm" wrap="nowrap" align="flex-start" style={{ cursor: project ? 'pointer' : undefined }} onClick={() => project && navigate(`/admin/projects/${project.projectId}${i.tab ? `/${i.tab}` : ''}`, { replace: true })}>
            <ThemeIcon size={22} radius="xl" color={i.done ? 'green' : 'gray'} variant={i.done ? 'filled' : 'light'}>
              {i.done ? <IconCheck size={14} /> : <IconCircleDashed size={14} />}
            </ThemeIcon>
            <div>
              <Text size="sm" fw={600}>
                {i.label}
              </Text>
              <Text size="xs" c="dimmed">
                {i.text}
              </Text>
            </div>
          </Group>
        ))}
      </Stack>
    </Card>
  );
}

/** Archive keeps history; delete only when nothing uses the project. */
function ArchiveCard({ project }: { project: ProjectDetail }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const apply = useApplyProject();
  const [confirm, setConfirm] = useState<'archive' | 'delete' | null>(null);
  const status = useMutation({
    mutationFn: (active: boolean) => api(`/admin/projects/${project.projectId}/status`, { method: 'PATCH', body: { active }, schema: projectDetail }),
    onSuccess: (p) => {
      apply(p);
      void qc.invalidateQueries({ queryKey: ['admin'] });
      setConfirm(null);
      notifications.show({ message: p.active ? `${p.name} is active again. Check its team and dates.` : `${p.name} is archived.` });
    },
    onError: (e) => notifications.show({ color: 'red', message: errorText(e) }),
  });
  const remove = useMutation({
    mutationFn: () => api<void>(`/admin/projects/${project.projectId}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin'] });
      notifications.show({ message: `Deleted ${project.name}.` });
      navigate('/admin/projects', { replace: true });
    },
    onError: (e) => notifications.show({ color: 'red', message: errorText(e) }),
  });
  const u = project.usage;
  const usedBy = [
    u.timesheets && plural(u.timesheets, 'timesheet'),
    u.expenses && plural(u.expenses, 'expense report'),
    u.statusReports && plural(u.statusReports, 'status report'),
    project.team.length && plural(project.team.length, 'team member'),
  ].filter(Boolean);

  return (
    <Card>
      <Text fw={600} mb="xs">
        Archive or delete
      </Text>
      <Stack gap="sm">
        {project.active ? (
          <Button variant="default" color="orange" onClick={() => setConfirm('archive')}>
            Archive…
          </Button>
        ) : (
          <Button variant="default" onClick={() => status.mutate(true)} loading={status.isPending}>
            Restore
          </Button>
        )}
        <Tooltip label={`It has ${usedBy.join(', ')}. Archive it instead.`} disabled={project.canDelete} multiline w={240}>
          <div>
            <Button variant="subtle" color="red" fullWidth disabled={!project.canDelete} onClick={() => setConfirm('delete')}>
              Delete…
            </Button>
          </div>
        </Tooltip>
        {!project.canDelete && (
          <Text size="xs" c="dimmed">
            Delete is only for projects nothing uses. This one has {usedBy.join(', ')}.
          </Text>
        )}
      </Stack>
      <ResponsiveSheet opened={!!confirm} onClose={() => setConfirm(null)} title={confirm === 'delete' ? `Delete ${project.name}?` : `Archive ${project.name}?`} size="md">
        <Stack>
          {confirm === 'delete' ? (
            <Text size="sm">Nothing uses this project. It's removed with its tasks and approval routes. This can't be undone.</Text>
          ) : (
            <>
              <Text size="sm">It's hidden from project pickers and open assignments end today.</Text>
              <Text size="sm">
                {project.inFlight ? `${plural(project.inFlight, 'document')} waiting for approval carry on as normal. ` : ''}History is kept and you can restore it later.
              </Text>
            </>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              color={confirm === 'delete' ? 'red' : 'orange'}
              loading={status.isPending || remove.isPending}
              onClick={() => (confirm === 'delete' ? remove.mutate() : status.mutate(false))}
            >
              {confirm === 'delete' ? 'Delete project' : 'Archive project'}
            </Button>
          </Group>
        </Stack>
      </ResponsiveSheet>
    </Card>
  );
}

function TasksTab({ project }: { project: ProjectDetail }) {
  const apply = useApplyProject();
  const [editing, setEditing] = useState<ProjectTask | 'new' | null>(null);
  const work = project.tasks.filter((t) => !t.isLeave);
  const run = useMutation({
    mutationFn: (req: { path: string; method: 'PUT' | 'DELETE'; body?: unknown }) => api(`/admin/projects/${project.projectId}/tasks${req.path}`, { method: req.method, body: req.body, schema: projectDetail }),
    onSuccess: apply,
    onError: (e) => notifications.show({ color: 'red', message: errorText(e) }),
  });
  const move = (index: number, by: number) => {
    const ids = project.tasks.map((t) => t.taskId);
    [ids[index], ids[index + by]] = [ids[index + by]!, ids[index]!];
    run.mutate({ path: '/order', method: 'PUT', body: { taskIds: ids } });
  };

  return (
    <Stack>
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          What people log time against, in this order. Holiday and Vacation are always last.
        </Text>
        <Button leftSection={<IconPlus size={16} />} onClick={() => setEditing('new')}>
          Add task
        </Button>
      </Group>
      <Card padding={0}>
        <Table verticalSpacing="sm">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Task</Table.Th>
              <Table.Th>Description</Table.Th>
              <Table.Th>Hours booked</Table.Th>
              <Table.Th w={150} />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {project.tasks.map((t, i) => (
              <Table.Tr key={t.taskId}>
                <Table.Td>
                  <Group gap={6} wrap="nowrap">
                    {t.isLeave && <IconLock size={14} color="var(--tt-muted)" aria-label="System task" />}
                    <Text size="sm" fw={t.isLeave ? 400 : 600} c={t.isLeave ? 'dimmed' : undefined}>
                      {t.name}
                    </Text>
                  </Group>
                </Table.Td>
                <Table.Td>
                  <Text size="sm" c="dimmed" lineClamp={2}>
                    {t.isLeave ? 'System task' : t.description || '—'}
                  </Text>
                </Table.Td>
                <Table.Td>{t.hasTime ? <Badge variant="light" tt="none">Yes</Badge> : <Text size="sm" c="dimmed">No</Text>}</Table.Td>
                <Table.Td>
                  {!t.isLeave && (
                    <Group gap={2} justify="flex-end" wrap="nowrap">
                      <ActionIcon variant="subtle" color="gray" aria-label="Move up" disabled={i === 0 || run.isPending} onClick={() => move(i, -1)}>
                        <IconArrowUp size={16} />
                      </ActionIcon>
                      <ActionIcon variant="subtle" color="gray" aria-label="Move down" disabled={i === work.length - 1 || run.isPending} onClick={() => move(i, 1)}>
                        <IconArrowDown size={16} />
                      </ActionIcon>
                      <ActionIcon variant="subtle" color="gray" aria-label={`Edit ${t.name}`} onClick={() => setEditing(t)}>
                        <IconPencil size={16} />
                      </ActionIcon>
                      <Tooltip label={t.hasTime ? 'Hours are booked on it' : 'Delete'}>
                        <ActionIcon
                          variant="subtle"
                          color="red"
                          aria-label={`Delete ${t.name}`}
                          disabled={t.hasTime}
                          onClick={() => run.mutate({ path: `/${t.taskId}`, method: 'DELETE' })}
                        >
                          <IconTrash size={16} />
                        </ActionIcon>
                      </Tooltip>
                    </Group>
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>
      <TaskSheet project={project} editing={editing} onClose={() => setEditing(null)} />
    </Stack>
  );
}

function TaskSheet({ project, editing, onClose }: { project: ProjectDetail; editing: ProjectTask | 'new' | null; onClose: () => void }) {
  const apply = useApplyProject();
  const existing = editing && editing !== 'new' ? editing : null;
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [openedFor, setOpenedFor] = useState<typeof editing>(null);
  if (editing !== openedFor) {
    setOpenedFor(editing);
    setName(existing?.name ?? '');
    setDescription(existing?.description ?? '');
  }
  const save = useMutation({
    mutationFn: (req: { name: string; description: string; another: boolean }) =>
      api(`/admin/projects/${project.projectId}/tasks${existing ? `/${existing.taskId}` : ''}`, {
        method: existing ? 'PUT' : 'POST',
        body: { name: req.name, description: req.description.trim() || null },
        schema: projectDetail,
      }),
    onSuccess: (p, req) => {
      apply(p);
      if (!req.another) return onClose();
      // Keep anything typed while the save was in flight.
      setName((n) => (n === req.name ? '' : n));
      setDescription((d) => (d === req.description ? '' : d));
    },
  });
  const submit = (another: boolean) => save.mutate({ name, description, another });

  return (
    <ResponsiveSheet opened={!!editing} onClose={onClose} title={existing ? 'Edit task' : 'Add task'} size="md">
      <Stack>
        <TextInput label="Name" value={name} onChange={(e) => setName(e.currentTarget.value)} maxLength={100} error={fieldError(save.error, 'name')} data-autofocus />
        <Textarea label="Description" description="Shown as a hint when people log time." value={description} onChange={(e) => setDescription(e.currentTarget.value)} maxLength={1000} autosize minRows={2} />
        {save.error && !fieldError(save.error, 'name') && (
          <Text size="sm" c="red">
            {errorText(save.error)}
          </Text>
        )}
        <Group justify="space-between">
          {!existing ? (
            <Button variant="default" onClick={() => submit(true)} disabled={!name.trim()} loading={save.isPending}>
              Add another
            </Button>
          ) : (
            <span />
          )}
          <Button onClick={() => submit(false)} disabled={!name.trim()} loading={save.isPending}>
            {existing ? 'Save' : 'Add task'}
          </Button>
        </Group>
      </Stack>
    </ResponsiveSheet>
  );
}

/** Up to 5 ordered approvers per document type (NF-34). */
function ApprovalsTab({ project }: { project: ProjectDetail }) {
  const apply = useApplyProject();
  const users = useUsers();
  const [routes, setRoutes] = useState(project.routes);
  const dirty = JSON.stringify(routes) !== JSON.stringify(project.routes);
  const save = useMutation({
    mutationFn: () => api(`/admin/projects/${project.projectId}/routes`, { method: 'PUT', body: routes, schema: projectDetail }),
    onSuccess: (p) => {
      apply(p);
      notifications.show({ message: 'Approval routes saved. New submissions use them.' });
    },
  });
  const people = (users.data ?? []).filter((u) => u.active).map((u) => ({ value: u.userId, label: u.name }));
  const names = new Map((users.data ?? []).map((u) => [u.userId, u]));
  const team = new Set(project.team.filter((a) => a.current).map((a) => a.resourceId));
  const selfApprovers = [...new Set([...routes.timesheet, ...routes.expense])].filter((id) => team.has(id)).map((id) => names.get(id)?.name ?? id);
  const inactive = [...routes.timesheet, ...routes.expense].filter((id) => names.get(id) && !names.get(id)!.active);

  return (
    <Stack maw={720}>
      <RouteCard title="Timesheet route" ids={routes.timesheet} people={people} names={names} onChange={(ids) => setRoutes((r) => ({ ...r, timesheet: ids }))} />
      <RouteCard
        title="Expense route"
        ids={routes.expense}
        people={people}
        names={names}
        onChange={(ids) => setRoutes((r) => ({ ...r, expense: ids }))}
        note={!project.expensesAllowed ? 'Expenses are off for this project (Overview tab).' : undefined}
        extra={
          <Button size="xs" variant="subtle" onClick={() => setRoutes((r) => ({ ...r, expense: [...r.timesheet] }))} disabled={!routes.timesheet.length}>
            Same as timesheet
          </Button>
        }
      />
      {inactive.length > 0 && <Alert color="red">Inactive people can't approve. Replace them before saving.</Alert>}
      {selfApprovers.length > 0 && (
        <Alert color="orange">
          {selfApprovers.join(', ')} {selfApprovers.length === 1 ? 'is' : 'are'} also on the team, so they'd be asked to approve their own work.
        </Alert>
      )}
      <Text size="sm" c="dimmed">
        {project.inFlight ? `${plural(project.inFlight, 'document')} waiting for approval keep their current route. ` : ''}New submissions use the routes saved here.
      </Text>
      {save.error && <Alert color="red">{errorText(save.error)}</Alert>}
      <SaveBar visible={dirty} onSave={() => save.mutate()} onDiscard={() => setRoutes(project.routes)} saving={save.isPending} disabled={inactive.length > 0} />
    </Stack>
  );
}

function RouteCard({
  title,
  ids,
  people,
  names,
  onChange,
  note,
  extra,
}: {
  title: string;
  ids: string[];
  people: { value: string; label: string }[];
  names: Map<string, { name: string; active: boolean }>;
  onChange: (ids: string[]) => void;
  note?: string;
  extra?: React.ReactNode;
}) {
  const [adding, setAdding] = useState<string | null>(null);
  const swap = (i: number, by: number) => {
    const next = [...ids];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    onChange(next);
  };
  const choices = people.filter((p) => !ids.includes(p.value));

  return (
    <Card>
      <Group justify="space-between" mb="sm">
        <Text fw={600}>{title}</Text>
        {extra}
      </Group>
      {note && (
        <Text size="xs" c="dimmed" mb="xs">
          {note}
        </Text>
      )}
      <Stack gap="xs">
        {!ids.length && (
          <Text size="sm" c="var(--tt-danger)">
            No approvers: nobody can submit.
          </Text>
        )}
        {ids.map((id, i) => {
          const person = names.get(id);
          return (
            <Group key={id} justify="space-between" wrap="nowrap" p={6} style={{ border: '1px solid var(--tt-border)', borderRadius: 8 }}>
              <Group gap="sm" wrap="nowrap">
                <Badge circle variant="light">
                  {i + 1}
                </Badge>
                <Text size="sm" fw={500}>
                  {person?.name ?? id}
                </Text>
                {person && !person.active && (
                  <Badge color="red" variant="light" tt="none" size="sm">
                    Inactive
                  </Badge>
                )}
              </Group>
              <Group gap={2} wrap="nowrap">
                <ActionIcon variant="subtle" color="gray" aria-label="Move up" disabled={i === 0} onClick={() => swap(i, -1)}>
                  <IconArrowUp size={16} />
                </ActionIcon>
                <ActionIcon variant="subtle" color="gray" aria-label="Move down" disabled={i === ids.length - 1} onClick={() => swap(i, 1)}>
                  <IconArrowDown size={16} />
                </ActionIcon>
                <ActionIcon variant="subtle" color="red" aria-label={`Remove ${person?.name ?? id}`} onClick={() => onChange(ids.filter((x) => x !== id))}>
                  <IconX size={16} />
                </ActionIcon>
              </Group>
            </Group>
          );
        })}
        {ids.length < 5 && (
          <Select
            placeholder="+ Add approver"
            data={choices}
            value={adding}
            onChange={(v) => {
              if (v) onChange([...ids, v]);
              setAdding(null);
            }}
            searchable
            aria-label={`Add approver to ${title.toLowerCase()}`}
          />
        )}
      </Stack>
    </Card>
  );
}
