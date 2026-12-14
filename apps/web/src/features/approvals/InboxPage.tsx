import { Badge, Card, Collapse, Group, SegmentedControl, Stack, Tabs, Text, UnstyledButton } from '@mantine/core';
import { IconChevronRight, IconClock, IconReceipt } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { ApprovalItem, approvalItem, ApprovalTab, DocType } from '@timetrax/shared';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { StatusBadge } from '@/components/StatusBadge';
import { api } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { fmtHours, fmtMoney, fmtWeek, plural } from '@/lib/format';
import { useMe } from '@/lib/session';

const OLD_DAYS = 90;

/** F1: what's waiting for me, grouped by week; very old items folded away. */
export function InboxPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as ApprovalTab | null) ?? 'pending';
  const type = (params.get('type') as DocType | null) ?? undefined;
  const set = (k: string, v: string | undefined) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };

  const query = useQuery({
    queryKey: keys.approvals(tab, type),
    queryFn: () => api(`/approvals?tab=${tab}${type ? `&type=${type}` : ''}`, { schema: z.array(approvalItem) }),
  });

  return (
    <>
      <PageHeader title="Approvals" subtitle="Timesheets and expense reports routed to you." />
      <Tabs value={tab} onChange={(v) => set('tab', v === 'pending' ? undefined : (v ?? undefined))} mb="md">
        <Tabs.List>
          <Tabs.Tab value="pending">Waiting for me</Tabs.Tab>
          <Tabs.Tab value="approved">Approved</Tabs.Tab>
          <Tabs.Tab value="rejected">Sent back</Tabs.Tab>
        </Tabs.List>
      </Tabs>
      <SegmentedControl
        mb="md"
        size="xs"
        value={type ?? 'all'}
        onChange={(v) => set('type', v === 'all' ? undefined : v)}
        data={[
          { value: 'all', label: 'All' },
          { value: 'timesheet', label: 'Timesheets' },
          { value: 'expense', label: 'Expenses' },
        ]}
      />
      {query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data.length === 0 ? (
        <EmptyState title={tab === 'pending' ? 'Nothing waiting for you' : 'Nothing here yet'}>
          {tab === 'pending' ? "You're all caught up." : 'Items you decide on show up here.'}
        </EmptyState>
      ) : (
        <ItemList items={query.data} pending={tab === 'pending'} />
      )}
    </>
  );
}

function ItemList({ items, pending }: { items: ApprovalItem[]; pending: boolean }) {
  const [showOld, setShowOld] = useState(false);
  const recent = pending ? items.filter((i) => i.waitingDays <= OLD_DAYS) : items;
  const old = pending ? items.filter((i) => i.waitingDays > OLD_DAYS) : [];
  return (
    <Stack>
      <WeekGroups items={recent} />
      {old.length > 0 && (
        <Card withBorder>
          <UnstyledButton onClick={() => setShowOld((s) => !s)} w="100%">
            <Group justify="space-between">
              <Text fw={600}>{plural(old.length, 'item')} waiting more than 3 months</Text>
              <Text size="sm" c="anchor">
                {showOld ? 'Hide' : 'Show'}
              </Text>
            </Group>
          </UnstyledButton>
          <Collapse in={showOld}>
            <Stack mt="md">
              <WeekGroups items={old} />
            </Stack>
          </Collapse>
        </Card>
      )}
    </Stack>
  );
}

function WeekGroups({ items }: { items: ApprovalItem[] }) {
  const weeks = [...new Set(items.map((i) => i.weekStart))].sort().reverse();
  return (
    <>
      {weeks.map((w) => (
        <Stack key={w} gap="xs">
          <Text size="sm" fw={600} c="dimmed">
            {fmtWeek(w)}
          </Text>
          {items
            .filter((i) => i.weekStart === w)
            .map((i) => (
              <ItemRow key={`${i.docType}-${i.id}`} item={i} />
            ))}
        </Stack>
      ))}
    </>
  );
}

function ItemRow({ item }: { item: ApprovalItem }) {
  const me = useMe();
  const Icon = item.docType === 'timesheet' ? IconClock : IconReceipt;
  return (
    <Card component={Link} to={`/approvals/${item.docType}s/${item.id}`} padding="sm" withBorder>
      <Group justify="space-between" wrap="nowrap">
        <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
          <Icon size={20} color="var(--tt-muted)" aria-label={item.docType} />
          <Stack gap={0} style={{ minWidth: 0 }}>
            <Text fw={600} truncate>
              {item.resource.name}
            </Text>
            <Text size="sm" c="dimmed" truncate>
              {item.customerName} · {item.projectName}
            </Text>
          </Stack>
        </Group>
        <Group gap="sm" wrap="nowrap">
          <Stack gap={2} align="flex-end">
            <Text fw={600} className="num">
              {item.docType === 'timesheet' ? fmtHours(item.quantity, me.preferences.hoursFormat) : fmtMoney(item.quantity, item.currency ?? '')}
            </Text>
            {item.status.status === 'inApproval' || item.status.status === 'submitted' ? (
              item.waitingDays > 7 ? (
                <Badge color="orange" variant="light" size="sm" tt="none">
                  Waiting {plural(item.waitingDays, 'day')}
                </Badge>
              ) : (
                <Text size="xs" c="dimmed">
                  {item.waitingDays === 0 ? 'Today' : `${plural(item.waitingDays, 'day')} ago`}
                </Text>
              )
            ) : (
              <StatusBadge status={item.status} size="sm" />
            )}
          </Stack>
          <IconChevronRight size={18} color="var(--tt-muted)" />
        </Group>
      </Group>
    </Card>
  );
}
