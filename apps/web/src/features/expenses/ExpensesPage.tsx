import { Anchor, Button, Card, Group, SegmentedControl, Stack, Table, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconPlus } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExpenseReportSummary, TimesheetFilter } from '@timetrax/shared';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { StatusBadge } from '@/components/StatusBadge';
import { WeekLabel } from '@/components/WeekLabel';
import { api, ApiError } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { fmtMoney } from '@/lib/format';
import { useIsPhone } from '@/lib/responsive';

const FILTERS: { value: TimesheetFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'approved', label: 'Approved' },
];

const actionLabel = (r: ExpenseReportSummary) =>
  r.status.status === 'draft' ? 'Continue' : r.status.status === 'rejected' ? 'Fix and resubmit' : 'View';

/** D1: My expense reports. */
export function ExpensesPage() {
  const [params, setParams] = useSearchParams();
  const status = (FILTERS.find((f) => f.value === params.get('status'))?.value ?? 'all') as TimesheetFilter;
  const phone = useIsPhone();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const query = useQuery({ queryKey: keys.expenses(status), queryFn: () => api<ExpenseReportSummary[]>(`/expense-reports?status=${status}`), staleTime: 30_000 });
  const remove = useMutation({
    mutationFn: (id: number) => api<void>(`/expense-reports/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      notifications.show({ message: 'Draft deleted.' });
      void qc.invalidateQueries({ queryKey: ['expenses'] });
      void qc.invalidateQueries({ queryKey: keys.home });
    },
    onError: (e) => notifications.show({ color: 'red', message: e instanceof ApiError ? e.message : 'Not deleted.' }),
  });

  const newButton = (
    <Button component={Link} to="/expenses/new" leftSection={<IconPlus size={16} />}>
      New expense
    </Button>
  );

  return (
    <>
      <PageHeader title="My expenses" actions={newButton} />
      <SegmentedControl mb="md" value={status} onChange={(v) => setParams(v === 'all' ? {} : { status: v })} data={FILTERS} fullWidth={phone} />
      {query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : !query.data.length ? (
        <EmptyState title="No expenses." action={newButton} />
      ) : phone ? (
        <Stack gap="sm">
          {query.data.map((r) => (
            <Card key={r.id} padding="sm" component={Link} to={`/expenses/${r.id}`}>
              <Group justify="space-between" wrap="nowrap">
                <WeekLabel weekStart={r.weekStart} size="sm" stacked />
                <StatusBadge status={r.status} size="sm" />
              </Group>
              <Text size="sm">
                {r.customerName} · {r.description}
              </Text>
              <Text size="sm" fw={600} className="num">
                {fmtMoney(r.total, r.currency)} · {r.lineCount} {r.lineCount === 1 ? 'line' : 'lines'}
              </Text>
              {r.rejectComments && (
                <Text size="sm" c="var(--tt-danger)">
                  {r.rejectComments}
                </Text>
              )}
            </Card>
          ))}
        </Stack>
      ) : (
        <Card padding={0}>
          <Table highlightOnHover verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Week</Table.Th>
                <Table.Th>Project</Table.Th>
                <Table.Th>Description</Table.Th>
                <Table.Th ta="right">Amount</Table.Th>
                <Table.Th ta="right">Converted</Table.Th>
                <Table.Th>Status</Table.Th>
                <Table.Th>With</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {query.data.map((r) => (
                <Table.Tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/expenses/${r.id}`)}>
                  <Table.Td>
                    <WeekLabel weekStart={r.weekStart} size="sm" />
                  </Table.Td>
                  <Table.Td>
                    {r.customerName} · {r.projectName}
                  </Table.Td>
                  <Table.Td>{r.description}</Table.Td>
                  <Table.Td ta="right" className="num">
                    {fmtMoney(r.total, r.currency)}
                  </Table.Td>
                  <Table.Td ta="right" className="num">
                    {r.currency !== r.expenseCurrency ? fmtMoney(r.convertedTotal, r.expenseCurrency) : '—'}
                  </Table.Td>
                  <Table.Td>
                    <StatusBadge status={r.status} size="sm" />
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm" c={r.rejectComments ? 'var(--tt-danger)' : 'dimmed'} truncate maw={220}>
                      {r.rejectComments ?? r.status.nextApprover ?? ''}
                    </Text>
                  </Table.Td>
                  <Table.Td onClick={(e) => e.stopPropagation()}>
                    <Group gap="sm" wrap="nowrap">
                      <Anchor component={Link} to={`/expenses/${r.id}`} size="sm">
                        {actionLabel(r)}
                      </Anchor>
                      {r.status.status === 'draft' && r.neverSubmitted && (
                        <Anchor component="button" size="sm" c="var(--tt-danger)" onClick={() => remove.mutate(r.id)}>
                          Delete
                        </Anchor>
                      )}
                    </Group>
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
