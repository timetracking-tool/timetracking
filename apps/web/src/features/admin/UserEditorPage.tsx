import { Alert, Anchor, Badge, Button, Card, Grid, Group, SegmentedControl, Select, Stack, Switch, Tabs, Text, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminProject, adminUser, CreateUser, Employment, UserDetail, userDetail, UserType } from '@timetrax/shared';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { z } from 'zod';
import { PageHeader } from '@/components/PageHeader';
import { SaveBar } from '@/components/SaveBar';
import { ErrorState, LoadingState } from '@/components/States';
import { api, errorText, fieldError } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { fmtDay } from '@/lib/format';
import { AssignmentsTable } from './AssignmentsTable';
import { StatusSheet } from './UsersPage';

type Form = { [K in keyof CreateUser]: CreateUser[K] extends string | null ? string : CreateUser[K] };

const BLANK: Form = {
  userId: '',
  name: '',
  email: '',
  phone: '',
  country: 'US',
  type: 'Resource',
  srLead: false,
  employment: 'Employee',
  startDate: '',
  contractingCompany: '',
  managerId: '',
  substituteId: '',
};

const formOf = (u: UserDetail): Form => ({
  userId: u.userId,
  name: u.name,
  email: u.email ?? '',
  phone: u.phone ?? '',
  country: u.country ?? '',
  type: u.type,
  srLead: u.srLead,
  employment: u.employment ?? '',
  startDate: u.startDate ?? '',
  contractingCompany: u.contractingCompany,
  managerId: u.managerId ?? '',
  substituteId: u.substituteId ?? '',
});

const orNull = (s: string) => (s.trim() ? s.trim() : null);

/** I3: add or edit a user; their project assignments on the Projects tab. */
export function UserEditorPage() {
  const { id } = useParams();
  const detail = useQuery({
    queryKey: keys.admin.user(id ?? ''),
    queryFn: () => api(`/admin/users/${encodeURIComponent(id!)}`, { schema: userDetail }),
    enabled: !!id,
  });
  if (id && detail.isPending) return <LoadingState />;
  if (id && detail.isError) return <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />;
  return <UserForm key={id ?? 'new'} user={detail.data} />;
}

function UserForm({ user }: { user?: UserDetail }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { tab = 'details' } = useParams();
  const initial = user ? formOf(user) : BLANK;
  const [form, setForm] = useState<Form>(initial);
  const [statusOpen, setStatusOpen] = useState(false);
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  const users = useQuery({ queryKey: keys.admin.users, queryFn: () => api('/admin/users', { schema: z.array(adminUser) }) });
  const projects = useQuery({ queryKey: keys.admin.projects, queryFn: () => api('/admin/projects', { schema: z.array(adminProject) }), enabled: !!user });
  const people = (users.data ?? []).filter((u) => u.active && u.userId !== user?.userId).map((u) => ({ value: u.userId, label: u.name }));

  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: form.name,
        email: orNull(form.email),
        phone: orNull(form.phone),
        country: orNull(form.country),
        type: form.type,
        srLead: form.srLead,
        employment: (orNull(form.employment) as Employment | null) ?? null,
        startDate: orNull(form.startDate),
        contractingCompany: form.employment === 'Contractor' ? form.contractingCompany.trim() : '',
        managerId: orNull(form.managerId),
        substituteId: orNull(form.substituteId),
      };
      return user
        ? api(`/admin/users/${encodeURIComponent(user.userId)}`, { method: 'PUT', body, schema: userDetail })
        : api('/admin/users', { method: 'POST', body: { ...body, userId: form.userId.trim() }, schema: userDetail });
    },
    onSuccess: (u) => {
      qc.setQueryData(keys.admin.user(u.userId), u);
      void qc.invalidateQueries({ queryKey: keys.admin.users });
      if (user) {
        setForm(formOf(u));
        notifications.show({ message: 'Saved.' });
      } else {
        notifications.show({ color: 'green', message: `${u.name} added. Assign them to a project so they can log time.` });
        navigate(`/admin/users/${encodeURIComponent(u.userId)}/projects`, { replace: true });
      }
    },
  });
  const err = (path: string) => fieldError(save.error, path);
  const assigned = new Set(user?.assignments.map((a) => a.projectId));
  const projectOptions = (projects.data ?? []).filter((p) => p.active && !assigned.has(p.projectId)).map((p) => ({ value: String(p.projectId), label: `${p.customerName} · ${p.projectName}` }));
  const setTab = (t: string | null) => user && navigate(`/admin/users/${encodeURIComponent(user.userId)}${t === 'details' ? '' : `/${t}`}`, { replace: true });

  const details = (
    <>
      {save.error && !save.error.message.startsWith('Some values') && (
        <Alert color="red" mb="md">
          {errorText(save.error)}
        </Alert>
      )}
      <Grid gutter="md">
        <Grid.Col span={{ base: 12, md: 6 }}>
          <Card h="100%">
            <Text fw={600} mb="sm">
              Profile
            </Text>
            <Stack gap="sm">
              <TextInput
                label="User id"
                description={user ? "Can't be changed: timesheets and approvals point at it." : 'Up to 10 characters. It never changes.'}
                value={form.userId}
                onChange={(e) => set('userId', e.currentTarget.value)}
                disabled={!!user}
                maxLength={10}
                error={err('userId')}
                withAsterisk={!user}
              />
              <TextInput label="Name" value={form.name} onChange={(e) => set('name', e.currentTarget.value)} maxLength={50} error={err('name')} withAsterisk />
              <TextInput label="Email" description="Must match their company sign-in." value={form.email} onChange={(e) => set('email', e.currentTarget.value)} maxLength={100} error={err('email')} />
              <Group grow>
                <TextInput label="Phone" value={form.phone} onChange={(e) => set('phone', e.currentTarget.value)} maxLength={50} />
                <TextInput label="Country" description="2 letters" value={form.country} onChange={(e) => set('country', e.currentTarget.value.toUpperCase())} maxLength={2} error={err('country')} />
              </Group>
            </Stack>
          </Card>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 6 }}>
          <Stack h="100%">
            <Card>
              <Text fw={600} mb="sm">
                Access
              </Text>
              <Stack gap="sm">
                <div>
                  <Text size="sm" fw={500} mb={4}>
                    Role
                  </Text>
                  <SegmentedControl
                    value={form.type}
                    onChange={(v) => set('type', v as UserType)}
                    data={[
                      { value: 'Resource', label: 'Employee' },
                      { value: 'Administrator', label: 'Admin' },
                    ]}
                  />
                </div>
                <Switch label="Status report lead" description="Reads everyone's weekly status reports." checked={form.srLead} onChange={(e) => set('srLead', e.currentTarget.checked)} />
                {user && (
                  <Group justify="space-between">
                    <Group gap="xs">
                      <Badge color={user.active ? 'green' : 'gray'} variant="light" tt="none">
                        {user.active ? 'Active' : 'Inactive'}
                      </Badge>
                      {!user.active && user.inactiveDate && (
                        <Text size="xs" c="dimmed">
                          since {fmtDay(user.inactiveDate)}
                        </Text>
                      )}
                    </Group>
                    <Button size="xs" variant="subtle" color={user.active ? 'red' : undefined} onClick={() => setStatusOpen(true)}>
                      {user.active ? 'Deactivate…' : 'Reactivate'}
                    </Button>
                  </Group>
                )}
                {user && user.routes.length > 0 && (
                  <Text size="sm" c={user.active ? 'dimmed' : 'var(--tt-danger)'}>
                    Approves on:{' '}
                    {user.routes.map((r, i) => (
                      <span key={`${r.projectId}${r.docType}`}>
                        {i > 0 && ', '}
                        <Anchor component={Link} to={`/admin/projects/${r.projectId}/approvals`} size="sm">
                          {r.customerName} · {r.projectName}
                        </Anchor>{' '}
                        ({r.docType === 'expense' ? 'expenses' : 'timesheets'})
                      </span>
                    ))}
                  </Text>
                )}
              </Stack>
            </Card>
            <Card style={{ flex: 1 }}>
              <Text fw={600} mb="sm">
                Employment
              </Text>
              <Stack gap="sm">
                <SegmentedControl
                  value={form.employment || 'Employee'}
                  onChange={(v) => set('employment', v)}
                  data={[
                    { value: 'Employee', label: 'Employee' },
                    { value: 'Contractor', label: 'Contractor' },
                  ]}
                />
                {form.employment === 'Contractor' && (
                  <TextInput label="Contracting company" value={form.contractingCompany} onChange={(e) => set('contractingCompany', e.currentTarget.value)} maxLength={50} />
                )}
                <TextInput type="date" label="Start date" value={form.startDate} onChange={(e) => set('startDate', e.currentTarget.value)} w={200} />
                <Select label="Line manager" placeholder="None" data={people} value={form.managerId || null} onChange={(v) => set('managerId', v ?? '')} searchable clearable error={err('managerId')} />
                <Select
                  label="Substitute approver"
                  description="Approves for them while they're away."
                  placeholder="None"
                  data={people}
                  value={form.substituteId || null}
                  onChange={(v) => set('substituteId', v ?? '')}
                  searchable
                  clearable
                />
              </Stack>
            </Card>
          </Stack>
        </Grid.Col>
      </Grid>
      <SaveBar
        visible={dirty || !user}
        onSave={() => save.mutate()}
        onDiscard={user ? () => setForm(initial) : () => navigate('/admin/users')}
        saving={save.isPending}
        saveLabel={user ? 'Save' : 'Create user'}
        message={user ? undefined : 'Add their projects on the next step.'}
        disabled={!form.name.trim() || (!user && !form.userId.trim())}
      />
    </>
  );

  return (
    <>
      <PageHeader
        title={user ? user.name : 'Add user'}
        subtitle={user ? `${user.userId} · ${user.type === 'Administrator' ? 'Admin' : 'Employee'}` : 'Users are never deleted: deactivate them when they leave.'}
        badge={
          user && (
            <Badge color={user.active ? 'green' : 'gray'} variant="light" tt="none">
              {user.active ? 'Active' : 'Inactive'}
            </Badge>
          )
        }
        back="/admin/users"
      />
      {user ? (
        <Tabs value={tab} onChange={setTab}>
          <Tabs.List mb="md">
            <Tabs.Tab value="details">Details</Tabs.Tab>
            <Tabs.Tab value="projects">Projects · {user.assignments.filter((a) => a.current).length}</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="details">{details}</Tabs.Panel>
          <Tabs.Panel value="projects">
            <AssignmentsTable
              rows={user.assignments}
              mode="user"
              owner={user.userId}
              options={projectOptions}
              disabled={user.active ? undefined : 'Reactivate them first'}
            />
          </Tabs.Panel>
        </Tabs>
      ) : (
        details
      )}
      <StatusSheet user={statusOpen && user ? { userId: user.userId, name: user.name, active: user.active, onRoutes: user.routes.length } : null} onClose={() => setStatusOpen(false)} />
    </>
  );
}
