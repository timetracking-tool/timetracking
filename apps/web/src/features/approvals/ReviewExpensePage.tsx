import { Alert, Card, Grid, Group, Stack, Table, Text } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { ExpenseReview, expenseReview } from '@timetrax/shared';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ApprovalTimeline } from '@/components/ApprovalTimeline';
import { PageHeader } from '@/components/PageHeader';
import { ErrorState, LoadingState } from '@/components/States';
import { StatusBadge } from '@/components/StatusBadge';
import { WeekLabel } from '@/components/WeekLabel';
import { api, ApiError } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { fmtDay, fmtMoney } from '@/lib/format';
import { useIsPhone } from '@/lib/responsive';
import { ReceiptsCard } from '../expenses/Receipts';
import { DecisionBar } from './DecisionBar';
import { RejectSheet } from './RejectSheet';
import { useDecision } from './useDecision';

/** F3: expense lines with totals and approve / send back. */
export function ReviewExpensePage() {
  const id = Number(useParams().id);
  const query = useQuery({
    queryKey: keys.review('expense', id),
    queryFn: () => api(`/approvals/expenses/${id}`, { schema: expenseReview }),
  });
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  return <Review data={query.data} />;
}

function Review({ data }: { data: ExpenseReview }) {
  const phone = useIsPhone();
  const { item } = data;
  const currency = item.currency ?? '';
  const decision = useDecision('expense', item.id);
  const [rejecting, setRejecting] = useState(false);
  const reimbursable = data.lines.filter((l) => l.paidBy === 'self').reduce((s, l) => s + l.amount, 0);

  return (
    <>
      <PageHeader
        title={item.resource.name}
        subtitle={
          <>
            {item.customerName} · {item.projectName} · <WeekLabel weekStart={item.weekStart} />
          </>
        }
        badge={<StatusBadge status={item.status} />}
        back="/approvals"
      />
      {decision.error && (
        <Alert color="red" mb="md">
          {decision.error instanceof ApiError ? decision.error.message : 'Something went wrong.'}
        </Alert>
      )}
      {data.flags.map((f) => (
        <Alert key={f} color="orange" icon={<IconAlertTriangle />} mb="xs" p="xs">
          {f}
        </Alert>
      ))}
      <Grid gutter="md" mt="sm">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <Stack>
            <Card>
              {data.description && <Text mb="xs">{data.description}</Text>}
              <Text size="sm">
                Total <b className="num">{fmtMoney(item.quantity, currency)}</b>
                {data.convertedAmount != null && data.conversionRate ? (
                  <>
                    {' '}
                    (rate {data.conversionRate}) → <b className="num">{data.convertedAmount.toFixed(2)}</b>
                  </>
                ) : null}
                {' · '}Reimbursable <b className="num">{fmtMoney(reimbursable, currency)}</b>
              </Text>
            </Card>
            <Card padding={phone ? 'sm' : 0}>
              {phone ? (
                <Stack gap="xs">
                  {data.lines.map((l, i) => (
                    <div key={i}>
                      <Group justify="space-between">
                        <Text size="sm" fw={600}>
                          {fmtDay(l.date)} · {l.categoryName}
                        </Text>
                        <Text size="sm" fw={600} className="num">
                          {l.amount.toFixed(2)}
                        </Text>
                      </Group>
                      <Text size="xs" c="dimmed">
                        {l.paidBy === 'self' ? 'Self' : 'Company'}
                        {l.description && ` · ${l.description}`}
                      </Text>
                    </div>
                  ))}
                </Stack>
              ) : (
                <Table verticalSpacing="xs">
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>Date</Table.Th>
                      <Table.Th>Category</Table.Th>
                      <Table.Th>Paid by</Table.Th>
                      <Table.Th>Description</Table.Th>
                      <Table.Th ta="right">Amount</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {data.lines.map((l, i) => (
                      <Table.Tr key={i}>
                        <Table.Td>{fmtDay(l.date)}</Table.Td>
                        <Table.Td>{l.categoryName}</Table.Td>
                        <Table.Td>{l.paidBy === 'self' ? 'Self' : 'Company'}</Table.Td>
                        <Table.Td>{l.description}</Table.Td>
                        <Table.Td ta="right" className="num">
                          {l.amount.toFixed(2)}
                        </Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              )}
            </Card>
            {data.canDecide && !phone && <DecisionBar onApprove={() => decision.approve.mutate()} onReject={() => setRejecting(true)} approving={decision.approve.isPending} />}
          </Stack>
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 4 }}>
          <Stack>
            <ReceiptsCard report={{ id: item.id, receipts: data.receipts }} />
            <Card>
              <Text fw={600} mb="md">
                Approval
              </Text>
              <ApprovalTimeline steps={data.timeline} />
            </Card>
          </Stack>
        </Grid.Col>
      </Grid>
      {data.canDecide && phone && (
        <DecisionBar sticky onApprove={() => decision.approve.mutate()} onReject={() => setRejecting(true)} approving={decision.approve.isPending} />
      )}
      <RejectSheet
        opened={rejecting}
        onClose={() => setRejecting(false)}
        who={item.resource.name}
        loading={decision.reject.isPending}
        onReject={(reason) => decision.reject.mutate(reason)}
      />
    </>
  );
}
