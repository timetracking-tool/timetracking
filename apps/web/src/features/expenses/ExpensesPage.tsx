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

const NOWRAP = { whiteSpace: 'nowrap' } as const;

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
          <Table.ScrollContainer minWidth={700} type="native">
          <Table highlightOnHover verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Week</Table.Th>
                <Table.Th>Project</Table.Th>
                <Table.Th>Description</Table.Th>
                <Table.Th ta="right" style={NOWRAP}>
                  Amount
                </Table.Th>
                <Table.Th>Status</Table.Th>
                {/* Below 1200 px the row itself opens the report. */}
                <Table.Th visibleFrom="lg" />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {query.data.map((r) => (
                <Table.Tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/expenses/${r.id}`)}>
                  <Table.Td style={NOWRAP}>
                    <WeekLabel weekStart={r.weekStart} size="sm" stacked />
                  </Table.Td>
                  <Table.Td miw={140}>
                    <Text size="sm" fw={500} lineClamp={2} title={r.projectName}>
                      {r.projectName}
                    </Text>
                    <Text size="xs" c="dimmed" lineClamp={1}>
                      {r.customerName}
                    </Text>
                  </Table.Td>
                  <Table.Td miw={140}>
                    <Text size="sm" lineClamp={2} title={r.description}>
                      {r.description}
                    </Text>
                  </Table.Td>
                  <Table.Td ta="right" style={NOWRAP}>
                    <Text size="sm" className="num">
                      {fmtMoney(r.total, r.currency)}
                    </Text>
                    {r.currency !== r.expenseCurrency && (
                      <Text size="xs" c="dimmed" className="num" title="Converted">
                        {fmtMoney(r.convertedTotal, r.expenseCurrency)}
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td miw={140} maw={240}>
                    <StatusBadge status={r.status} size="sm" />
                    {(r.rejectComments || r.status.nextApprover) && (
                      <Text
                        size="xs"
                        mt={2}
                        c={r.rejectComments ? 'var(--tt-danger)' : 'dimmed'}
                        lineClamp={2}
                        title={r.rejectComments ?? undefined}
                      >
                        {r.rejectComments ?? `With ${r.status.nextApprover}`}
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td ta="right" visibleFrom="lg" onClick={(e) => e.stopPropagation()}>
                    <Group gap="sm" wrap="nowrap" justify="flex-end">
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
          </Table.ScrollContainer>
        </Card>
      )}
    </>
  );
}
