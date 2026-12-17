import { Anchor, Button, Card, Group, SegmentedControl, Stack, Table, Text } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { TimesheetFilter, timesheetListItem, TimesheetListItem } from '@timetrax/shared';
import { z } from 'zod';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { StatusBadge } from '@/components/StatusBadge';
import { WeekLabel } from '@/components/WeekLabel';
import { api } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { fmtHours, fmtDate, fmtStamp } from '@/lib/format';
import { useIsPhone } from '@/lib/responsive';
import { TimeSwitch } from './WeekPage';

const FILTERS: { value: TimesheetFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'approved', label: 'Approved' },
];

/** Draft and Rejected weeks open the editor; everything else opens the detail (C5). */
const linkFor = (t: TimesheetListItem) =>
  t.status.status === 'draft' || t.status.status === 'rejected' ? `/time/${t.weekStart}?project=${t.projectId}` : `/time/${t.weekStart}/${t.projectId}`;

function withNote(t: TimesheetListItem): string {
  if (t.status.status === 'rejected') return t.rejectComments ?? 'Sent back';
  if (t.status.nextApprover) return `With ${t.status.nextApprover}`;
  if (t.status.status === 'draft') return `Due ${fmtDate(t.dueDate)}`;
  return '';
}

/** C6: My timesheets, filters in the URL. */
export function HistoryPage() {
  const [params, setParams] = useSearchParams();
  const status = (FILTERS.find((f) => f.value === params.get('status'))?.value ?? 'all') as TimesheetFilter;
  const phone = useIsPhone();
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: keys.timesheets(status),
    queryFn: () => api<TimesheetListItem[]>(`/timesheets?status=${status}`, { schema: z.array(timesheetListItem) }),
    staleTime: 30_000,
  });

  return (
    <>
      <PageHeader title="My timesheets" back={phone ? '/time' : undefined} actions={!phone && <TimeSwitch value="history" />} />
      <SegmentedControl
        mb="md"
        value={status}
        onChange={(v) => setParams(v === 'all' ? {} : { status: v })}
        data={FILTERS}
        fullWidth={phone}
      />
      {query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : !query.data.length ? (
        <EmptyState title="No timesheets.">Weeks you save or submit show up in this list.</EmptyState>
      ) : phone ? (
        <Stack gap="sm">
          {query.data.map((t) => (
            <Card key={t.timesheetId} padding="sm" component={Link} to={linkFor(t)}>
              <Group justify="space-between" wrap="nowrap">
                <WeekLabel weekStart={t.weekStart} size="sm" stacked />
                <StatusBadge status={t.status} size="sm" />
              </Group>
              <Text size="sm">
                {t.customerName} · {fmtHours(t.totalHours)} h ({fmtHours(t.billableHours)} billable)
              </Text>
              {withNote(t) && (
                <Text size="sm" c={t.status.status === 'rejected' ? 'var(--tt-danger)' : 'dimmed'} lineClamp={2}>
                  {withNote(t)}
                </Text>
              )}
              {t.status.status === 'rejected' && (
                <Button size="xs" mt="xs" variant="light" color="red">
                  Fix and resubmit
                </Button>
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
                <Table.Th ta="right">Hours</Table.Th>
                <Table.Th>Status</Table.Th>
                <Table.Th>Submitted</Table.Th>
                {/* Below 1200 px the row itself opens the timesheet. */}
                <Table.Th visibleFrom="lg" />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {query.data.map((t) => (
                <Table.Tr key={t.timesheetId} style={{ cursor: 'pointer' }} onClick={() => navigate(linkFor(t))}>
                  <Table.Td style={{ whiteSpace: 'nowrap' }}>
                    <WeekLabel weekStart={t.weekStart} size="sm" stacked />
                  </Table.Td>
                  <Table.Td miw={140}>
                    <Text size="sm" fw={500} lineClamp={2} title={t.projectName}>
                      {t.projectName}
                    </Text>
                    <Text size="xs" c="dimmed" lineClamp={1}>
                      {t.customerName}
                    </Text>
                  </Table.Td>
                  <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>
                    <Text size="sm" className="num">
                      {fmtHours(t.totalHours)} h
                    </Text>
                    <Text size="xs" c="dimmed" className="num">
                      {fmtHours(t.billableHours)} billable
                    </Text>
                  </Table.Td>
                  <Table.Td miw={140} maw={260}>
                    <StatusBadge status={t.status} size="sm" />
                    {withNote(t) && (
                      <Text
                        size="xs"
                        mt={2}
                        c={t.status.status === 'rejected' ? 'var(--tt-danger)' : 'dimmed'}
                        lineClamp={2}
                        title={withNote(t)}
                      >
                        {withNote(t)}
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm" style={{ whiteSpace: 'nowrap' }} title={t.submittedDate ? fmtStamp(t.submittedDate) : undefined}>
                      {t.submittedDate ? fmtDate(t.submittedDate.slice(0, 10)) : '—'}
                    </Text>
                  </Table.Td>
                  <Table.Td ta="right" visibleFrom="lg">
                    <Anchor component={Link} to={linkFor(t)} size="sm" onClick={(e) => e.stopPropagation()} style={{ whiteSpace: 'nowrap' }}>
                      {t.status.status === 'rejected' ? 'Fix and resubmit' : t.status.status === 'draft' ? 'Continue' : 'View'}
                    </Anchor>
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
