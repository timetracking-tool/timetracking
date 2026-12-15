import { Anchor, Box, Card, Group, Progress, SegmentedControl, SimpleGrid, Stack, Table, Text } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { myHours, MyHoursPeriod } from '@timetrax/shared';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { PageHeader } from '@/components/PageHeader';
import { ErrorState, LoadingState } from '@/components/States';
import { StatusBadge } from '@/components/StatusBadge';
import { WeekLabel } from '@/components/WeekLabel';
import { api } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { fmtDate, fmtHours } from '@/lib/format';
import { useIsPhone } from '@/lib/responsive';
import { useMe } from '@/lib/session';

/** G4: my own hours; numbers and lists, no charts (frontend-design §6.7). */
export function MyHoursPage() {
  const [params, setParams] = useSearchParams();
  const period = (params.get('period') as MyHoursPeriod | null) ?? '4w';
  const fmt = useMe().preferences.hoursFormat;
  const phone = useIsPhone();
  const navigate = useNavigate();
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
            {fmtDate(query.data.from)} – {fmtDate(query.data.to)}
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
          <Card padding={0}>
            <Text fw={600} px="md" pt="md" pb="xs">
              By week
            </Text>
            <Table highlightOnHover verticalSpacing="sm" horizontalSpacing="md" layout="fixed">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Week</Table.Th>
                  <Table.Th w={phone ? 64 : 100} ta="right">
                    Hours
                  </Table.Th>
                  {!phone && <Table.Th w={260}>Status</Table.Th>}
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {query.data.byWeek.map((w) => (
                  <Table.Tr key={w.weekStart} style={{ cursor: 'pointer' }} onClick={() => navigate(`/time/${w.weekStart}`)}>
                    <Table.Td>
                      <Anchor component={Link} to={`/time/${w.weekStart}`} underline="never" c="inherit" onClick={(e) => e.stopPropagation()}>
                        <WeekLabel weekStart={w.weekStart} size="sm" stacked={phone} />
                      </Anchor>
                      {phone && w.status && (
                        <Box mt={6}>
                          <StatusBadge status={w.status} size="sm" />
                        </Box>
                      )}
                    </Table.Td>
                    <Table.Td ta="right" fw={600} c={w.hours ? undefined : 'dimmed'} className="num" style={{ verticalAlign: phone ? 'top' : undefined }}>
                      {fmtHours(w.hours, fmt)}
                    </Table.Td>
                    {!phone && <Table.Td>{w.status ? <StatusBadge status={w.status} size="sm" /> : <Text size="sm" c="dimmed">–</Text>}</Table.Td>}
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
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
