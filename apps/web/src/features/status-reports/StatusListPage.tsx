import { Badge, Card, Group, Stack, Text } from '@mantine/core';
import { IconChevronRight } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { StatusReportListItem, statusReportListItem } from '@timetrax/shared';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { api } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { fmtWeek } from '@/lib/format';

const STATE: Record<StatusReportListItem['state'], { label: string; color: string }> = {
  done: { label: 'Sent', color: 'green' },
  missing: { label: 'Missing', color: 'red' },
  due: { label: 'Due this week', color: 'orange' },
};

/** E1: weekly status reports for projects that require them. */
export function StatusListPage() {
  const query = useQuery({ queryKey: keys.statusReports, queryFn: () => api('/status-reports', { schema: z.array(statusReportListItem) }) });

  return (
    <>
      <PageHeader title="Status reports" subtitle="A short weekly update for projects that ask for one." />
      {query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data.length === 0 ? (
        <EmptyState title="No status reports needed">None of your projects ask for a weekly status report.</EmptyState>
      ) : (
        <Stack gap="xs">
          {query.data.map((r) => (
            <Card key={`${r.projectId}-${r.weekStart}`} component={Link} to={`/status/${r.projectId}/${r.weekStart}`} padding="sm" withBorder>
              <Group justify="space-between" wrap="nowrap">
                <Stack gap={0} style={{ minWidth: 0 }}>
                  <Text fw={600} truncate>
                    {r.customerName} · {r.projectName}
                  </Text>
                  <Text size="sm" c="dimmed">
                    {fmtWeek(r.weekStart)}
                  </Text>
                </Stack>
                <Group gap="xs" wrap="nowrap">
                  <Badge color={STATE[r.state].color} variant="light" tt="none">
                    {STATE[r.state].label}
                  </Badge>
                  <IconChevronRight size={18} color="var(--tt-muted)" />
                </Group>
              </Group>
            </Card>
          ))}
        </Stack>
      )}
    </>
  );
}
