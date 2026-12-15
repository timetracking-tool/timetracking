import { Alert, Anchor, Button, Card, Checkbox, Group, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconAlertTriangle, IconInfoCircle, IconX } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isoWeekNumber, isValidWeekStart, SubmitResult, weekView as weekViewSchema, WeekView } from '@timetrax/shared';
import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { PageHeader } from '@/components/PageHeader';
import { ErrorState, LoadingState } from '@/components/States';
import { api, ApiError } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { fmtDay, fmtHours, fmtRange, plural } from '@/lib/format';
import { projectTotal, reviewFindings, submittable, weekTotals } from '../model/grid';

/** C4: what will be submitted, to whom, and what to check first (NF-05). */
export function SubmitPage() {
  const { weekStart = '' } = useParams();
  const query = useQuery({
    queryKey: keys.week(weekStart),
    queryFn: () => api<WeekView>(`/weeks/${weekStart}`, { schema: weekViewSchema }),
    enabled: isValidWeekStart(weekStart),
  });
  if (!isValidWeekStart(weekStart)) return <Navigate to="/time" replace />;
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  return <SubmitReview view={query.data} />;
}

function SubmitReview({ view }: { view: WeekView }) {
  const [params] = useSearchParams();
  const candidates = submittable(view);
  const preselect = params.get('projects')?.split(',').map(Number);
  const [selected, setSelected] = useState<string[]>(() =>
    candidates.filter((p) => !preselect || preselect.includes(p.projectId)).map((p) => String(p.projectId)),
  );
  const qc = useQueryClient();
  const navigate = useNavigate();
  const chosen = candidates.filter((p) => selected.includes(String(p.projectId)));
  const findings = useMemo(() => reviewFindings(view, chosen, fmtDay), [view, chosen]);
  const errors = findings.filter((f) => f.kind === 'error');
  const advisories = findings.filter((f) => f.kind === 'advisory');
  const noExpense = chosen.filter((p) => p.allowsExpenses && !p.expenseReportId);
  const back = `/time/${view.weekStart}`;

  const submit = useMutation({
    mutationFn: () =>
      api<SubmitResult>('/timesheets/submit', { method: 'POST', body: { weekStart: view.weekStart, projectIds: chosen.map((p) => p.projectId) } }),
    onSuccess: (res) => {
      const to = [...new Set(res.submitted.map((s) => s.sentTo))].join(', ');
      notifications.show({ color: 'green', title: `Submitted ${plural(res.submitted.length, 'timesheet')}`, message: `Sent to ${to}.` });
      void qc.invalidateQueries({ queryKey: keys.week(view.weekStart) });
      void qc.invalidateQueries({ queryKey: keys.home });
      void qc.invalidateQueries({ queryKey: ['timesheets'] });
      navigate(back);
    },
  });

  return (
    <Stack maw={720} mx="auto">
      <PageHeader
        title={`Submit week ${isoWeekNumber(view.weekStart)}`}
        back={back}
        subtitle={`${fmtRange(view.weekStart)} · ${fmtHours(weekTotals(view.projects).total)} h this week`}
      />

      {!candidates.length ? (
        <Alert icon={<IconInfoCircle />} title="Nothing to submit">
          No unsubmitted hours this week. <Anchor component={Link} to={back}>Back to week</Anchor>
        </Alert>
      ) : (
        <Card>
          <Checkbox.Group value={selected} onChange={setSelected}>
            <Stack gap="md">
              {candidates.map((p) => (
                <Checkbox
                  key={p.projectId}
                  value={String(p.projectId)}
                  label={
                    <Group justify="space-between" w="100%" wrap="nowrap">
                      <Text fw={600}>
                        {p.customerName} · {p.projectName}
                        {p.status.status === 'rejected' && (
                          <Text span c="var(--tt-danger)" size="sm" fw={500}>
                            {' '}
                            (resubmit)
                          </Text>
                        )}
                      </Text>
                      <Text fw={700} className="num">
                        {fmtHours(projectTotal(p.cells))} h
                      </Text>
                    </Group>
                  }
                  description={
                    <>
                      {fmtHours(p.cells.reduce((s, c) => s + c.billable, 0))} billable · {fmtHours(p.cells.reduce((s, c) => s + c.nonBillable, 0))} non-billable
                      <br />
                      {p.route.length ? `Approvers: ${p.route.map((r) => r.name).join(' → ')}` : 'No approver assigned'}
                    </>
                  }
                  styles={{ labelWrapper: { width: '100%' } }}
                />
              ))}
            </Stack>
          </Checkbox.Group>
        </Card>
      )}

      {errors.map((f, i) => (
        <Alert key={`e${i}`} color="red" icon={<IconX />} p="sm">
          <Group justify="space-between">
            <Text size="sm">{f.text}</Text>
            {f.date && (
              <Anchor component={Link} to={`${back}?day=${f.date}`} size="sm">
                Fix
              </Anchor>
            )}
          </Group>
        </Alert>
      ))}
      {advisories.map((f, i) => (
        <Alert key={`a${i}`} color="orange" icon={<IconAlertTriangle />} p="sm">
          <Group justify="space-between">
            <Text size="sm">{f.text}</Text>
            {f.taskId && (
              <Anchor component={Link} to={`${back}?day=${f.date}&project=${f.projectId}`} size="sm">
                Add
              </Anchor>
            )}
          </Group>
        </Alert>
      ))}
      {noExpense.map((p) => (
        <Alert key={`x${p.projectId}`} color="blue" icon={<IconInfoCircle />} p="sm">
          <Group justify="space-between">
            <Text size="sm">No expense for {p.customerName} this week.</Text>
            <Anchor component={Link} to={`/expenses/new?project=${p.projectId}&week=${view.weekStart}`} size="sm">
              Add expenses
            </Anchor>
          </Group>
        </Alert>
      ))}

      {submit.error && (
        <Alert color="red" title="Not submitted">
          {submit.error instanceof ApiError ? submit.error.message : 'Try again.'}
        </Alert>
      )}

      <Group justify="space-between">
        <Button variant="default" component={Link} to={back}>
          Cancel
        </Button>
        <Button onClick={() => submit.mutate()} loading={submit.isPending} disabled={!chosen.length || errors.length > 0}>
          Submit {plural(chosen.length, 'timesheet')}
        </Button>
      </Group>
    </Stack>
  );
}
