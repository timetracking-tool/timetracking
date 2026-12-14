import { Alert, Button, Card, Grid, Group, Stack, Text, Textarea } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { StatusReport, statusReport, StatusReportBody } from '@timetrax/shared';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { PageHeader } from '@/components/PageHeader';
import { ErrorState, LoadingState } from '@/components/States';
import { api, ApiError } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { fmtWeek } from '@/lib/format';

const FIELDS: { key: keyof StatusReportBody; label: string; hint: string }[] = [
  { key: 'workCompleted', label: 'Work completed', hint: 'What got done this week.' },
  { key: 'workPlanned', label: 'Planned for next week', hint: 'What comes next.' },
  { key: 'issues', label: 'Issues and risks', hint: 'Anything blocking or worrying.' },
  { key: 'notes', label: 'Notes', hint: 'Anything else the team should know.' },
];

const bodyOf = (r: StatusReport): StatusReportBody => ({ workCompleted: r.workCompleted, workPlanned: r.workPlanned, issues: r.issues, notes: r.notes });

/** E2: four text sections; can start from last week's plan. */
export function StatusEditorPage() {
  const projectId = Number(useParams().projectId);
  const weekStart = useParams().weekStart ?? '';
  const query = useQuery({
    queryKey: keys.statusReport(projectId, weekStart),
    queryFn: () => api(`/status-reports/${projectId}/${weekStart}`, { schema: statusReport }),
  });
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  return <Editor key={`${projectId}-${weekStart}`} report={query.data} />;
}

function Editor({ report }: { report: StatusReport }) {
  const qc = useQueryClient();
  const [body, setBody] = useState<StatusReportBody>(() => bodyOf(report));
  const [dirty, setDirty] = useState(false);
  const set = (k: keyof StatusReportBody, v: string) => {
    setBody((b) => ({ ...b, [k]: v }));
    setDirty(true);
  };

  const save = useMutation({
    mutationFn: () => api(`/status-reports/${report.projectId}/${report.weekStart}`, { method: 'PUT', body, schema: statusReport }),
    onSuccess: (r) => {
      qc.setQueryData(keys.statusReport(r.projectId, r.weekStart), r);
      void qc.invalidateQueries({ queryKey: keys.statusReports });
      void qc.invalidateQueries({ queryKey: keys.home });
      setDirty(false);
      notifications.show({ color: 'green', message: 'Status report saved.' });
    },
  });

  const startFromLastWeek = () => {
    if (!report.lastWeek) return;
    setBody((b) => ({ ...b, workCompleted: b.workCompleted || report.lastWeek!.workPlanned }));
    setDirty(true);
  };

  return (
    <>
      <PageHeader title={`${report.customerName} · ${report.projectName}`} subtitle={fmtWeek(report.weekStart)} back="/status" />
      {save.error && (
        <Alert color="red" mb="md">
          {save.error instanceof ApiError ? save.error.message : 'Something went wrong.'}
        </Alert>
      )}
      <Grid gutter="md">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <Card>
            <Stack>
              {report.lastWeek?.workPlanned && !body.workCompleted && (
                <Button variant="light" onClick={startFromLastWeek} style={{ alignSelf: 'flex-start' }}>
                  Start from last week's plan
                </Button>
              )}
              {FIELDS.map((f) => (
                <Textarea
                  key={f.key}
                  label={f.label}
                  description={f.hint}
                  value={body[f.key]}
                  onChange={(e) => set(f.key, e.currentTarget.value)}
                  maxLength={5000}
                  autosize
                  minRows={3}
                />
              ))}
              <Group justify="flex-end">
                <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!dirty && report.exists}>
                  {report.exists ? 'Save changes' : 'Save report'}
                </Button>
              </Group>
            </Stack>
          </Card>
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 4 }}>
          <Card>
            <Text fw={600} mb="xs">
              Last week
            </Text>
            {report.lastWeek ? (
              <Stack gap="sm">
                {FIELDS.filter((f) => report.lastWeek![f.key]).map((f) => (
                  <div key={f.key}>
                    <Text size="xs" fw={600} c="dimmed">
                      {f.label}
                    </Text>
                    <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
                      {report.lastWeek![f.key]}
                    </Text>
                  </div>
                ))}
              </Stack>
            ) : (
              <Text size="sm" c="dimmed">
                No report last week.
              </Text>
            )}
          </Card>
        </Grid.Col>
      </Grid>
    </>
  );
}
