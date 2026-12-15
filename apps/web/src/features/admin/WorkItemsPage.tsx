import { Badge, Card, Chip, Group, SegmentedControl, Table, Text } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { approvalItem, DocType, WorkItemStatus } from '@timetrax/shared';
import { useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { StatusBadge } from '@/components/StatusBadge';
import { WeekLabel } from '@/components/WeekLabel';
import { api } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { fmtMoney } from '@/lib/format';

/** I10: every timesheet and expense report across people, by status. Read-only for now. */
export function WorkItemsPage() {
  const [params, setParams] = useSearchParams();
  const status = (params.get('status') as WorkItemStatus | null) ?? 'pending';
  const type = (params.get('type') as DocType | null) ?? undefined;
  const set = (k: string, v: string | undefined) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };
  const query = useQuery({
    queryKey: keys.admin.workItems(status, type),
    queryFn: () => api(`/admin/work-items?status=${status}${type ? `&type=${type}` : ''}`, { schema: z.array(approvalItem) }),
  });

  return (
    <>
      <PageHeader title="Work items" />
      <Group mb="md" justify="space-between">
        <Chip.Group value={status} onChange={(v) => set('status', v as string)}>
          <Group gap="xs">
            <Chip value="pending">Waiting for approval</Chip>
            <Chip value="draft">Not sent</Chip>
            <Chip value="rejected">Sent back</Chip>
            <Chip value="approved">Approved</Chip>
            <Chip value="all">All</Chip>
          </Group>
        </Chip.Group>
        <SegmentedControl
          size="xs"
          value={type ?? 'all'}
          onChange={(v) => set('type', v === 'all' ? undefined : v)}
          data={[
            { value: 'all', label: 'All' },
            { value: 'timesheet', label: 'Timesheets' },
            { value: 'expense', label: 'Expenses' },
          ]}
        />
      </Group>
      {query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data.length === 0 ? (
        <EmptyState title="Nothing here">No items with this status.</EmptyState>
      ) : (
        <Card padding={0}>
          <Table.ScrollContainer minWidth={720}>
            <Table verticalSpacing="sm">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Person</Table.Th>
                  <Table.Th>Project</Table.Th>
                  <Table.Th>Week</Table.Th>
                  <Table.Th>Type</Table.Th>
                  <Table.Th ta="right">Hours / amount</Table.Th>
                  <Table.Th>Status</Table.Th>
                  <Table.Th ta="right">Waiting</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {query.data.map((i) => (
                  <Table.Tr key={`${i.docType}-${i.id}`}>
                    <Table.Td>{i.resource.name}</Table.Td>
                    <Table.Td>
                      <Text size="sm">{i.projectName}</Text>
                      <Text size="xs" c="dimmed">
                        {i.customerName}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <WeekLabel weekStart={i.weekStart} size="sm" />
                    </Table.Td>
                    <Table.Td>{i.docType === 'timesheet' ? 'Timesheet' : 'Expense'}</Table.Td>
                    <Table.Td ta="right" className="num">
                      {i.docType === 'timesheet' ? i.quantity.toFixed(2) : fmtMoney(i.quantity, i.currency ?? '')}
                    </Table.Td>
                    <Table.Td>
                      <StatusBadge status={i.status} size="sm" />
                    </Table.Td>
                    <Table.Td ta="right">
                      {i.waitingSince ? (
                        <Badge color={i.waitingDays > 7 ? 'orange' : 'gray'} variant="light" tt="none">
                          {i.waitingDays} d
                        </Badge>
                      ) : (
                        '—'
                      )}
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Card>
      )}
    </>
  );
}
