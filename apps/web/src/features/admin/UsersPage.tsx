import { Badge, Button, Card, Chip, Group, Stack, Table, Text, Textarea, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconPlus, IconSearch } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminUser, adminUser } from '@timetrax/shared';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { PageHeader } from '@/components/PageHeader';
import { ResponsiveSheet } from '@/components/ResponsiveSheet';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { api, ApiError } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { useIsPhone } from '@/lib/responsive';

type Filter = 'active' | 'inactive' | 'unassigned' | 'all';

/** I2: users come from the directory; admins only deactivate or reactivate (never delete). */
export function UsersPage() {
  const phone = useIsPhone();
  const [params, setParams] = useSearchParams();
  const filter: Filter = params.get('unassigned') ? 'unassigned' : ((params.get('show') as Filter | null) ?? 'active');
  const [search, setSearch] = useState('');
  const [changing, setChanging] = useState<AdminUser | null>(null);
  const query = useQuery({ queryKey: keys.admin.users, queryFn: () => api('/admin/users', { schema: z.array(adminUser) }) });

  const setFilter = (f: Filter) => setParams(f === 'active' ? {} : f === 'unassigned' ? { unassigned: '1' } : { show: f }, { replace: true });
  const rows = (query.data ?? [])
    .filter((u) => (filter === 'all' ? true : filter === 'active' ? u.active : filter === 'inactive' ? !u.active : u.active && u.projectCount === 0))
    .filter((u) => `${u.name} ${u.userId} ${u.email ?? ''}`.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <>
      <PageHeader
        title="Users"
        subtitle="Users are never deleted: their history points at them. Deactivate stops sign-in."
        actions={
          <Button component={Link} to="/admin/users/new" leftSection={<IconPlus size={16} />}>
            Add user
          </Button>
        }
      />
      <Group mb="md" justify="space-between">
        <Chip.Group value={filter} onChange={(v) => setFilter(v as Filter)}>
          <Group gap="xs">
            <Chip value="active">Active</Chip>
            <Chip value="unassigned">No projects</Chip>
            <Chip value="inactive">Inactive</Chip>
            <Chip value="all">All</Chip>
          </Group>
        </Chip.Group>
        <TextInput placeholder="Search name or email" leftSection={<IconSearch size={16} />} value={search} onChange={(e) => setSearch(e.currentTarget.value)} w={phone ? '100%' : 260} />
      </Group>
      {query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState title="No users match">Try another filter or search.</EmptyState>
      ) : phone ? (
        <Stack gap="xs">
          {rows.map((u) => (
            <Card key={u.userId} padding="sm" component={Link} to={`/admin/users/${encodeURIComponent(u.userId)}`}>
              <Group justify="space-between">
                <Text fw={600}>{u.name}</Text>
                <ActiveBadge active={u.active} />
              </Group>
              <Text size="xs" c="dimmed">
                {u.type} · {u.projectCount} projects · on {u.onRoutes} routes
              </Text>
            </Card>
          ))}
        </Stack>
      ) : (
        <Card padding={0}>
          <Table verticalSpacing="sm" highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Name</Table.Th>
                <Table.Th>Type</Table.Th>
                <Table.Th>Manager</Table.Th>
                <Table.Th ta="right">Projects</Table.Th>
                <Table.Th ta="right">On routes</Table.Th>
                <Table.Th>Status</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((u) => (
                <Table.Tr key={u.userId}>
                  <Table.Td>
                    <Text size="sm" fw={600} component={Link} to={`/admin/users/${encodeURIComponent(u.userId)}`} c="anchor">
                      {u.name}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {u.email}
                    </Text>
                  </Table.Td>
                  <Table.Td>{u.type}</Table.Td>
                  <Table.Td>{u.manager ?? '—'}</Table.Td>
                  <Table.Td ta="right" className="num">
                    {u.projectCount}
                  </Table.Td>
                  <Table.Td ta="right" className="num">
                    {u.onRoutes}
                  </Table.Td>
                  <Table.Td>
                    <ActiveBadge active={u.active} />
                  </Table.Td>
                  <Table.Td ta="right">
                    <Group gap={4} justify="flex-end" wrap="nowrap">
                      <Button size="xs" variant="subtle" component={Link} to={`/admin/users/${encodeURIComponent(u.userId)}`}>
                        Edit
                      </Button>
                      <Button size="xs" variant="subtle" color={u.active ? 'red' : undefined} onClick={() => setChanging(u)}>
                        {u.active ? 'Deactivate…' : 'Reactivate'}
                      </Button>
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Card>
      )}
      <StatusSheet user={changing} onClose={() => setChanging(null)} />
    </>
  );
}

const ActiveBadge = ({ active }: { active: boolean }) => (
  <Badge color={active ? 'green' : 'gray'} variant="light" tt="none">
    {active ? 'Active' : 'Inactive'}
  </Badge>
);

/** Deactivating needs a reason and warns about routes the person approves on. */
export function StatusSheet({ user, onClose }: { user: Pick<AdminUser, 'userId' | 'name' | 'active' | 'onRoutes'> | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const deactivating = !!user?.active;
  const change = useMutation({
    mutationFn: () => api(`/admin/users/${user!.userId}/status`, { method: 'PATCH', body: { active: !deactivating, reason: reason.trim() || undefined }, schema: adminUser }),
    onSuccess: (u) => {
      void qc.invalidateQueries({ queryKey: ['admin'] });
      notifications.show({ message: `${u.name} is now ${u.active ? 'active' : 'inactive'}.` });
      setReason('');
      onClose();
    },
  });

  return (
    <ResponsiveSheet opened={!!user} onClose={onClose} title={user ? `${deactivating ? 'Deactivate' : 'Reactivate'} ${user.name}` : ''} size="md">
      {user && (
        <Stack>
          {deactivating ? (
            <>
              <Text size="sm">They can no longer sign in. Their timesheets and expenses are kept.</Text>
              {user.onRoutes > 0 && (
                <Text size="sm" c="var(--tt-warning)">
                  They approve on {user.onRoutes} project routes. Items routed to them will wait until you change those routes.
                </Text>
              )}
              <Textarea label="Reason" placeholder="For example: left the company" value={reason} onChange={(e) => setReason(e.currentTarget.value)} maxLength={500} />
            </>
          ) : (
            <Text size="sm">They can sign in again and log time on their assigned projects.</Text>
          )}
          {change.error && (
            <Text size="sm" c="red">
              {change.error instanceof ApiError ? change.error.message : 'Something went wrong.'}
            </Text>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              Cancel
            </Button>
            <Button color={deactivating ? 'red' : undefined} onClick={() => change.mutate()} loading={change.isPending} disabled={deactivating && !reason.trim()}>
              {deactivating ? 'Deactivate' : 'Reactivate'}
            </Button>
          </Group>
        </Stack>
      )}
    </ResponsiveSheet>
  );
}
