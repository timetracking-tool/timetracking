import { Badge, Button, Card, Chip, Group, Stack, Table, Text, TextInput } from '@mantine/core';
import { IconPlus, IconSearch } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { AdminProject, adminProject } from '@timetrax/shared';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { api } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { fmtDate } from '@/lib/format';
import { useIsPhone } from '@/lib/responsive';

type Filter = 'active' | 'attention' | 'inactive' | 'all';

const needsAttention = (p: AdminProject) => p.active && !p.hasTimesheetRoute;

/** I5: project list; "needs attention" = active with no timesheet approver. Rows open the editor (I6). */
export function ProjectsPage() {
  const phone = useIsPhone();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filter: Filter = params.get('attention') ? 'attention' : ((params.get('show') as Filter | null) ?? 'active');
  const [search, setSearch] = useState('');
  const query = useQuery({ queryKey: keys.admin.projects, queryFn: () => api('/admin/projects', { schema: z.array(adminProject) }) });

  const setFilter = (f: Filter) => setParams(f === 'active' ? {} : f === 'attention' ? { attention: '1' } : { show: f }, { replace: true });
  const rows = (query.data ?? [])
    .filter((p) => (filter === 'all' ? true : filter === 'active' ? p.active : filter === 'inactive' ? !p.active : needsAttention(p)))
    .filter((p) => `${p.projectName} ${p.customerName}`.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <>
      <PageHeader
        title="Projects"
        actions={
          <Button component={Link} to="/admin/projects/new" leftSection={<IconPlus size={16} />}>
            Add project
          </Button>
        }
      />
      <Group mb="md" justify="space-between">
        <Chip.Group value={filter} onChange={(v) => setFilter(v as Filter)}>
          <Group gap="xs">
            <Chip value="active">Active</Chip>
            <Chip value="attention">Needs attention</Chip>
            <Chip value="inactive">Inactive</Chip>
            <Chip value="all">All</Chip>
          </Group>
        </Chip.Group>
        <TextInput placeholder="Search project or customer" leftSection={<IconSearch size={16} />} value={search} onChange={(e) => setSearch(e.currentTarget.value)} w={phone ? '100%' : 260} />
      </Group>
      {query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState title="No projects match">Try another filter or search.</EmptyState>
      ) : phone ? (
        <Stack gap="xs">
          {rows.map((p) => (
            <Card key={p.projectId} padding="sm" component={Link} to={`/admin/projects/${p.projectId}`}>
              <Group justify="space-between" wrap="nowrap">
                <Text fw={600} truncate>
                  {p.customerName} · {p.projectName}
                </Text>
                <RouteBadge p={p} />
              </Group>
              <Text size="xs" c="dimmed">
                {p.teamSize} people · {p.manager ?? 'No manager'}
              </Text>
            </Card>
          ))}
        </Stack>
      ) : (
        <Card padding={0}>
          <Table verticalSpacing="sm" highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Project</Table.Th>
                <Table.Th>Manager</Table.Th>
                <Table.Th>Dates</Table.Th>
                <Table.Th ta="right">Team</Table.Th>
                <Table.Th>Approvers</Table.Th>
                <Table.Th>Status</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((p) => (
                <Table.Tr key={p.projectId} onClick={() => navigate(`/admin/projects/${p.projectId}`)} style={{ cursor: 'pointer' }}>
                  <Table.Td>
                    <Text size="sm" fw={600}>
                      {p.projectName}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {p.customerName}
                    </Text>
                  </Table.Td>
                  <Table.Td>{p.manager ?? '—'}</Table.Td>
                  <Table.Td>
                    <Text size="sm">
                      {p.startDate ? fmtDate(p.startDate) : '—'} – {p.endDate ? fmtDate(p.endDate) : 'open'}
                    </Text>
                  </Table.Td>
                  <Table.Td ta="right" className="num">
                    {p.teamSize}
                  </Table.Td>
                  <Table.Td>
                    <RouteBadge p={p} />
                  </Table.Td>
                  <Table.Td>
                    <Badge color={p.active ? 'green' : 'gray'} variant="light" tt="none">
                      {p.status}
                    </Badge>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Card>
      )}
    </>
  );
}

function RouteBadge({ p }: { p: AdminProject }) {
  if (needsAttention(p))
    return (
      <Badge color="red" variant="light" tt="none">
        No approver
      </Badge>
    );
  return (
    <Text size="sm" c="dimmed">
      Time{p.hasExpenseRoute ? ' · Expenses' : ''}
    </Text>
  );
}
