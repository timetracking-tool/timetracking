import { Card, Group, Progress, SegmentedControl, SimpleGrid, Stack, Text } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { myHours, MyHoursPeriod } from '@timetrax/shared';
import { Link, useSearchParams } from 'react-router-dom';
import { PageHeader } from '@/components/PageHeader';
import { ErrorState, LoadingState } from '@/components/States';
import { StatusBadge } from '@/components/StatusBadge';
import { api } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { fmtDay, fmtHours, fmtWeek } from '@/lib/format';
import { useMe } from '@/lib/session';

/** G4: my own hours; numbers and lists, no charts (frontend-design §6.7). */
export function MyHoursPage() {
  const [params, setParams] = useSearchParams();
  const period = (params.get('period') as MyHoursPeriod | null) ?? '4w';
  const fmt = useMe().preferences.hoursFormat;
  const query = useQuery({ queryKey: keys.myHours(period), queryFn: () => api(`/reports/my-hours?period=${period}`, { schema: myHours }) });

  return (
    <>
      <PageHeader title="My hours" />
      <SegmentedControl
        mb="md"
        value={period}
        onChange={(v) => setParams(v === '4w' ? {} : { period: v }, { replace: true })}
        data={[
          { value: '4w', label: 'Last 4 weeks' },
          { value: 'month', label: 'This month' },
          { value: 'year', label: 'This year' },
        ]}
      />
      {query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <Stack>
          <Text size="sm" c="dimmed">
            {fmtDay(query.data.from)} – {fmtDay(query.data.to)}
          </Text>
          <SimpleGrid cols={{ base: 1, sm: 3 }}>
            <Stat label="Total" value={fmtHours(query.data.total, fmt)} />
            <Stat label="Billable" value={fmtHours(query.data.billable, fmt)} />
            <Stat label="Holiday and vacation" value={fmtHours(query.data.leaveHours, fmt)} />
          </SimpleGrid>
          <Card>
            <Text fw={600} mb="sm">
              By project
            </Text>
            <Stack gap="sm">
              {query.data.byProject.map((p) => (
                <div key={p.projectName}>
                  <Group justify="space-between" mb={4}>
                    <Text size="sm">
                      {p.customerName} · {p.projectName}
                    </Text>
                    <Text size="sm" fw={600} className="num">
                      {fmtHours(p.hours, fmt)}
                    </Text>
                  </Group>
                  <Progress value={query.data.total ? (p.hours / query.data.total) * 100 : 0} size="sm" aria-hidden />
                </div>
              ))}
            </Stack>
          </Card>
          <Card>
            <Text fw={600} mb="sm">
              By week
            </Text>
            <Stack gap={6}>
              {query.data.byWeek.map((w) => (
                <Group
                  key={w.weekStart}
                  justify="space-between"
                  renderRoot={(props) => <Link {...props} to={`/time/${w.weekStart}`} />}
                  style={{ color: 'inherit', textDecoration: 'none' }}
                >
                  <Text size="sm">{fmtWeek(w.weekStart)}</Text>
                  <Group gap="sm">
                    <Text size="sm" fw={600} className="num">
                      {fmtHours(w.hours, fmt)}
                    </Text>
                    {w.status && <StatusBadge status={w.status} size="sm" />}
                  </Group>
                </Group>
              ))}
            </Stack>
          </Card>
        </Stack>
      )}
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      <Text size="xl" fw={700} className="num">
        {value}
      </Text>
    </Card>
  );
}
