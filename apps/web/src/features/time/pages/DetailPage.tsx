import { Alert, Button, Card, Grid, Group, Stack, Text, Title } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isValidWeekStart, timesheetDetail, TimesheetDetail, WeekView } from '@timetrax/shared';
import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { ApprovalTimeline } from '@/components/ApprovalTimeline';
import { PageHeader } from '@/components/PageHeader';
import { RecallButton } from '@/components/RecallButton';
import { ErrorState, LoadingState } from '@/components/States';
import { StatusBadge } from '@/components/StatusBadge';
import { WeekLabel } from '@/components/WeekLabel';
import { api } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { fmtDayLong, fmtHours, fmtDate, fmtStamp } from '@/lib/format';
import { useIsPhone } from '@/lib/responsive';
import { DayList } from '../components/DayList';
import { EntrySheet, EntryTarget } from '../components/EntryEditor';
import { ProjectCard } from '../components/ProjectGrid';
import { projectTotal } from '../model/grid';

/** C5: one project-week, read-only, with its approval timeline (NF-10). */
export function DetailPage() {
  const { weekStart = '', projectId = '' } = useParams();
  const valid = isValidWeekStart(weekStart) && Number(projectId) > 0;
  const query = useQuery({
    queryKey: keys.timesheetDetail(weekStart, Number(projectId)),
    queryFn: () => api<TimesheetDetail>(`/weeks/${weekStart}/timesheets/${projectId}`, { schema: timesheetDetail }),
    enabled: valid,
  });
  const phone = useIsPhone();
  const qc = useQueryClient();
  const [target, setTarget] = useState<EntryTarget | null>(null);

  if (!valid) return <Navigate to="/time/history" replace />;
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;

  const { project, week, timeline, submittedDate, paidDate } = query.data;
  const readOnly = { ...project, allowedActions: [] as never[] };
  const view: WeekView = { ...week, expectedHours: 40, projects: [readOnly] };
  const editable = project.allowedActions.includes('save');

  return (
    <>
      <PageHeader
        title={`${project.customerName} · ${project.projectName}`}
        subtitle={
          <>
            <WeekLabel weekStart={week.weekStart} /> · {fmtHours(projectTotal(project.cells))} h{submittedDate ? ` · submitted ${fmtStamp(submittedDate)}` : ''}
          </>
        }
        badge={<StatusBadge status={project.status} />}
        back="/time/history"
        actions={
          <Group gap="sm">
            {project.allowedActions.includes('recall') && project.timesheetId && (
              <RecallButton
                path={`/timesheets/${project.timesheetId}/recall`}
                onRecalled={() => {
                  for (const key of ['timesheet', 'week', 'timesheets', 'approvals', 'home', 'me'])
                    void qc.invalidateQueries({ queryKey: [key] });
                }}
              />
            )}
            <Button variant="default" component={Link} to={`/time/${week.weekStart}`}>
              Back to week
            </Button>
          </Group>
        }
      />
      {project.status.status === 'rejected' && (
        <Alert color="red" title="Sent back" mb="md">
          <Stack gap="xs" align="flex-start">
            <Text size="sm">{project.rejectComments}</Text>
            <Button size="xs" color="red" component={Link} to={`/time/${week.weekStart}?project=${project.projectId}`}>
              Edit and resubmit
            </Button>
          </Stack>
        </Alert>
      )}
      {project.status.paid && paidDate && (
        <Alert color="teal" mb="md">
          Approved · Paid {fmtDate(paidDate.slice(0, 10))}
        </Alert>
      )}
      <Grid gutter="md">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          {phone ? (
            <Stack gap="md">
              {week.days
                .filter((d) => project.cells.some((c) => c.date === d))
                .map((d) => (
                  <Stack key={d} gap={4}>
                    <Title order={3}>{fmtDayLong(d)}</Title>
                    <DayList projects={[readOnly]} date={d} weekStart={week.weekStart} onOpen={setTarget} />
                  </Stack>
                ))}
            </Stack>
          ) : (
            <ProjectCard project={readOnly} days={week.days} rowOffset={0} collapsible={false} handlers={{ onTyped: () => undefined, onOpen: setTarget }} />
          )}
          {editable && (
            <Text size="sm" c="dimmed" mt="sm">
              This week isn't submitted yet. <Link to={`/time/${week.weekStart}?project=${project.projectId}`}>Edit it</Link>.
            </Text>
          )}
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 4 }}>
          <Card>
            <Group justify="space-between" mb="md">
              <Text fw={600}>Approval</Text>
              {project.route.length > 0 && (
                <Text size="xs" c="dimmed">
                  {project.route.map((r) => r.name).join(' → ')}
                </Text>
              )}
            </Group>
            {timeline.length ? <ApprovalTimeline steps={timeline} /> : <Text size="sm" c="dimmed">Not submitted yet.</Text>}
          </Card>
        </Grid.Col>
      </Grid>
      <EntrySheet view={view} target={target} onApply={() => undefined} onClose={() => setTarget(null)} />
    </>
  );
}
