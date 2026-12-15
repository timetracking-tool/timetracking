import { Alert, Anchor, Card, Grid, Group, Stack, Table, Text } from '@mantine/core';
import { IconAlertTriangle, IconReceipt } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { TimesheetReview, timesheetReview } from '@timetrax/shared';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApprovalTimeline } from '@/components/ApprovalTimeline';
import { PageHeader } from '@/components/PageHeader';
import { ErrorState, LoadingState } from '@/components/States';
import { StatusBadge } from '@/components/StatusBadge';
import { WeekLabel } from '@/components/WeekLabel';
import { api, ApiError } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { fmtDay, fmtDom, fmtHours, fmtMoney, fmtWeekday, plural } from '@/lib/format';
import { useIsPhone } from '@/lib/responsive';
import { useMe } from '@/lib/session';
import { cellTotal, dayTotal, getCell, projectTotal, rowTotal } from '@/features/time/model/grid';
import { DecisionBar } from './DecisionBar';
import { RejectSheet } from './RejectSheet';
import { useDecision } from './useDecision';

/** F2: read-only week with context (other projects, recent weeks) and approve / send back. */
export function ReviewTimesheetPage() {
  const id = Number(useParams().id);
  const query = useQuery({
    queryKey: keys.review('timesheet', id),
    queryFn: () => api(`/approvals/timesheets/${id}`, { schema: timesheetReview }),
  });
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  return <Review data={query.data} />;
}

function Review({ data }: { data: TimesheetReview }) {
  const phone = useIsPhone();
  const fmt = useMe().preferences.hoursFormat;
  const { item } = data;
  const decision = useDecision('timesheet', item.id);
  const [rejecting, setRejecting] = useState(false);
  const descriptions = data.cells.filter((c) => c.billableDescription.trim() || c.nonBillableDescription.trim());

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
            <Card padding={phone ? 'sm' : 0}>
              {phone ? (
                <Stack gap="xs">
                  {data.days.map((d) => {
                    const total = dayTotal(data.cells, d);
                    return (
                      <Group key={d} justify="space-between">
                        <Text size="sm">{fmtDay(d)}</Text>
                        <Text size="sm" fw={600} className="num" c={total ? undefined : 'dimmed'}>
                          {total ? fmtHours(total, fmt) : '–'}
                        </Text>
                      </Group>
                    );
                  })}
                  <Group justify="space-between" pt="xs" style={{ borderTop: '1px solid var(--tt-border)' }}>
                    <Text fw={600}>Total</Text>
                    <Text fw={700} className="num">
                      {fmtHours(projectTotal(data.cells), fmt)}
                    </Text>
                  </Group>
                </Stack>
              ) : (
                <Table.ScrollContainer minWidth={640}>
                  <Table verticalSpacing="xs">
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>Task</Table.Th>
                        {data.days.map((d) => (
                          <Table.Th key={d} ta="center">
                            {fmtWeekday(d)} {fmtDom(d)}
                          </Table.Th>
                        ))}
                        <Table.Th ta="right">Total</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {data.tasks
                        .filter((t) => rowTotal(data.cells, t.taskId) > 0)
                        .map((t) => (
                          <Table.Tr key={t.taskId}>
                            <Table.Td>{t.name}</Table.Td>
                            {data.days.map((d) => {
                              const h = cellTotal(getCell(data.cells, t.taskId, d));
                              return (
                                <Table.Td key={d} ta="center" className="num" c={h ? undefined : 'dimmed'}>
                                  {h ? fmtHours(h, fmt) : '–'}
                                </Table.Td>
                              );
                            })}
                            <Table.Td ta="right" fw={600} className="num">
                              {fmtHours(rowTotal(data.cells, t.taskId), fmt)}
                            </Table.Td>
                          </Table.Tr>
                        ))}
                      <Table.Tr>
                        <Table.Td fw={600}>Day total</Table.Td>
                        {data.days.map((d) => (
                          <Table.Td key={d} ta="center" fw={600} className="num">
                            {dayTotal(data.cells, d) ? fmtHours(dayTotal(data.cells, d), fmt) : '–'}
                          </Table.Td>
                        ))}
                        <Table.Td ta="right" fw={700} className="num">
                          {fmtHours(projectTotal(data.cells), fmt)}
                        </Table.Td>
                      </Table.Tr>
                    </Table.Tbody>
                  </Table>
                </Table.ScrollContainer>
              )}
            </Card>
            {descriptions.length > 0 && (
              <Card>
                <Text fw={600} mb="xs">
                  Descriptions
                </Text>
                <Stack gap="xs">
                  {descriptions.map((c) => (
                    <Text key={`${c.taskId}-${c.date}`} size="sm">
                      <b>{fmtDay(c.date)}</b> · {data.tasks.find((t) => t.taskId === c.taskId)?.name}:{' '}
                      {[c.billableDescription, c.nonBillableDescription].filter((s) => s.trim()).join(' / ')}
                    </Text>
                  ))}
                </Stack>
              </Card>
            )}
            {data.canDecide && !phone && <DecisionBar onApprove={() => decision.approve.mutate()} onReject={() => setRejecting(true)} approving={decision.approve.isPending} />}
          </Stack>
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 4 }}>
          <Stack>
            <Card>
              <Text fw={600} mb="xs">
                This week on {data.item.customerName}
              </Text>
              <Group justify="space-between" py={4}>
                <Text size="sm">Hours</Text>
                <Text size="sm" fw={600} className="num">
                  {fmtHours(projectTotal(data.cells), fmt)} h
                </Text>
              </Group>
              <Group justify="space-between" py={4} wrap="nowrap" align="flex-start">
                <Group gap={6} wrap="nowrap">
                  <IconReceipt size={16} color="var(--tt-muted)" aria-hidden />
                  <Text size="sm">Expenses</Text>
                </Group>
                {data.expense ? (
                  <Stack gap={2} align="flex-end">
                    <Group gap="xs" wrap="nowrap">
                      <StatusBadge status={data.expense.status} size="sm" />
                      <Text size="sm" fw={600} className="num">
                        {fmtMoney(data.expense.total, data.expense.currency)}
                      </Text>
                    </Group>
                    <Text size="xs" c="dimmed">
                      {plural(data.expense.lineCount, 'line')}
                      {data.expenseOpenable && (
                        <>
                          {' · '}
                          <Anchor component={Link} to={`/approvals/expenses/${data.expense.id}`} size="xs">
                            Open
                          </Anchor>
                        </>
                      )}
                    </Text>
                  </Stack>
                ) : (
                  <Text size="sm" c="dimmed">
                    None
                  </Text>
                )}
              </Group>
            </Card>
            <Card>
              <Text fw={600} mb="xs">
                Other projects this week
              </Text>
              {data.otherProjects.length ? (
                data.otherProjects.map((p) => (
                  <Group key={p.projectName} justify="space-between" py={4}>
                    <Text size="sm">{p.projectName}</Text>
                    <Group gap="xs">
                      <Text size="sm" className="num">
                        {fmtHours(p.hours, fmt)}
                      </Text>
                      <StatusBadge status={p.status} size="sm" />
                    </Group>
                  </Group>
                ))
              ) : (
                <Text size="sm" c="dimmed">
                  None.
                </Text>
              )}
            </Card>
            <Card>
              <Text fw={600} mb="xs">
                Recent weeks
              </Text>
              {data.lastWeeks.map((w) => (
                <Group key={w.weekStart} justify="space-between" py={2}>
                  <WeekLabel weekStart={w.weekStart} size="sm" />
                  <Text size="sm" className="num">
                    {fmtHours(w.hours, fmt)}
                  </Text>
                </Group>
              ))}
            </Card>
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

