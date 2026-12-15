import {
  Badge,
  Box,
  Button,
  Card,
  Checkbox,
  Collapse,
  Group,
  Modal,
  ScrollArea,
  SegmentedControl,
  Stack,
  Table,
  Tabs,
  Text,
  UnstyledButton,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconAlertTriangle, IconChecks, IconChevronRight, IconClock, IconReceipt } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApprovalItem, approvalItem, ApprovalTab, BULK_APPROVE_MAX, BulkApproveResult, DocType } from '@timetrax/shared';
import { createContext, useContext, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { StatusBadge } from '@/components/StatusBadge';
import { WeekLabel } from '@/components/WeekLabel';
import { api, errorText } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { fmtHours, fmtMoney, plural } from '@/lib/format';
import { useMe } from '@/lib/session';

const OLD_DAYS = 90;

/** NF-24: only timesheets without advisories can be approved in bulk (F9 default). */
const bulkable = (i: ApprovalItem) =>
  i.docType === 'timesheet' && i.advisories === 0 && (i.status.status === 'submitted' || i.status.status === 'inApproval');

interface Selection {
  enabled: boolean;
  selected: Set<number>;
  toggle: (id: number) => void;
}
const SelectionContext = createContext<Selection>({ enabled: false, selected: new Set(), toggle: () => undefined });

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
      <PageHeader title="Approvals" />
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
        <EmptyState title={tab === 'pending' ? 'No pending approvals' : 'No items'} />
      ) : tab === 'pending' ? (
        <PendingList items={query.data} />
      ) : (
        <ItemList items={query.data} pending={false} />
      )}
    </>
  );
}

/** Waiting items with a bulk-approve toolbar for clean timesheets. */
function PendingList({ items }: { items: ApprovalItem[] }) {
  const qc = useQueryClient();
  const fmt = useMe().preferences.hoursFormat;
  const eligible = useMemo(() => items.filter(bulkable), [items]);
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  const [confirming, setConfirming] = useState(false);
  // Drop ids that left the list after a refresh.
  const chosen = eligible.filter((i) => selected.has(i.id));
  const allChosen = chosen.length === Math.min(eligible.length, BULK_APPROVE_MAX);
  const toggle = (id: number) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else if (next.size < BULK_APPROVE_MAX) next.add(id);
      return next;
    });

  const bulk = useMutation({
    mutationFn: () =>
      api<BulkApproveResult>('/approvals/timesheets/bulk-approve', { method: 'POST', body: { timesheetIds: chosen.map((i) => i.id) } }),
    onSuccess: (r) => {
      setConfirming(false);
      setSelected(new Set());
      void qc.invalidateQueries({ queryKey: ['approvals'] });
      void qc.invalidateQueries({ queryKey: keys.me });
      void qc.invalidateQueries({ queryKey: keys.home });
      if (r.approved.length) notifications.show({ color: 'green', message: `Approved ${plural(r.approved.length, 'timesheet')}.` });
      if (r.skipped.length)
        notifications.show({
          color: 'orange',
          title: `${plural(r.skipped.length, 'timesheet')} not approved`,
          message: [...new Set(r.skipped.map((s) => s.reason))].join(' '),
          autoClose: 10000,
        });
    },
    onError: (e) => notifications.show({ color: 'red', message: errorText(e) }),
  });

  const selection: Selection = { enabled: eligible.length > 0, selected, toggle };
  const totalHours = chosen.reduce((s, i) => s + i.quantity, 0);

  return (
    <SelectionContext.Provider value={selection}>
      {eligible.length > 0 && (
        <Card padding="sm" mb="md">
          <Group justify="space-between" gap="sm">
            <Checkbox
              label={`Select timesheets without flags (${eligible.length})`}
              checked={chosen.length > 0 && allChosen}
              indeterminate={chosen.length > 0 && !allChosen}
              onChange={() => setSelected(allChosen && chosen.length ? new Set() : new Set(eligible.slice(0, BULK_APPROVE_MAX).map((i) => i.id)))}
            />
            <Button color="green" leftSection={<IconChecks size={16} />} disabled={!chosen.length} onClick={() => setConfirming(true)}>
              Approve selected{chosen.length ? ` (${chosen.length})` : ''}
            </Button>
          </Group>
        </Card>
      )}
      <ItemList items={items} pending />
      <Modal opened={confirming} onClose={() => setConfirming(false)} title={`Approve ${plural(chosen.length, 'timesheet')}?`} size="lg">
        <Stack>
          <Text size="sm">
            {plural(new Set(chosen.map((i) => i.resource.id)).size, 'person', 'people')} · {fmtHours(totalHours, fmt)} h in total
          </Text>
          <ScrollArea.Autosize mah={320}>
            <Table verticalSpacing={4} fz="sm">
              <Table.Tbody>
                {chosen.map((i) => (
                  <Table.Tr key={i.id}>
                    <Table.Td>{i.resource.name}</Table.Td>
                    <Table.Td c="dimmed">
                      {i.customerName} · {i.projectName}
                    </Table.Td>
                    <Table.Td>
                      <WeekLabel weekStart={i.weekStart} size="xs" />
                    </Table.Td>
                    <Table.Td ta="right" className="num">
                      {fmtHours(i.quantity, fmt)}
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </ScrollArea.Autosize>
          <Text size="xs" c="dimmed">
            Note: Each goes to its next approver, or is approved if you're the last step.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button color="green" onClick={() => bulk.mutate()} loading={bulk.isPending}>
              Approve {chosen.length}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </SelectionContext.Provider>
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
          <WeekLabel weekStart={w} size="sm" />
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
  const selection = useContext(SelectionContext);
  if (!selection.enabled) return <ItemCard item={item} />;
  const label = `Select ${item.resource.name}, ${item.projectName}`;
  return (
    <Group gap="sm" wrap="nowrap" align="center">
      <Box w={20}>
        {bulkable(item) && (
          <Checkbox aria-label={label} checked={selection.selected.has(item.id)} onChange={() => selection.toggle(item.id)} />
        )}
      </Box>
      <Box style={{ flex: 1, minWidth: 0 }}>
        <ItemCard item={item} />
      </Box>
    </Group>
  );
}

function ItemCard({ item }: { item: ApprovalItem }) {
  const me = useMe();
  const Icon = item.docType === 'timesheet' ? IconClock : IconReceipt;
  const waiting = item.status.status === 'inApproval' || item.status.status === 'submitted';
  return (
    <Card component={Link} to={`/approvals/${item.docType}s/${item.id}`} padding="sm" withBorder>
      <Group justify="space-between" wrap="nowrap">
        <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
          <Icon size={20} color="var(--tt-muted)" aria-label={item.docType} />
          <Stack gap={0} style={{ minWidth: 0 }}>
            <Text fw={600} truncate>
              {item.resource.name}
            </Text>
            <Group gap={6} wrap="nowrap">
              <Text size="sm" c="dimmed" truncate>
                {item.customerName} · {item.projectName}
              </Text>
              {waiting && item.advisories > 0 && (
                <Badge color="orange" variant="outline" size="sm" tt="none" leftSection={<IconAlertTriangle size={12} />} style={{ flexShrink: 0 }}>
                  {plural(item.advisories, 'flag')}
                </Badge>
              )}
            </Group>
          </Stack>
        </Group>
        <Group gap="sm" wrap="nowrap">
          <Stack gap={2} align="flex-end">
            <Text fw={600} className="num">
              {item.docType === 'timesheet' ? fmtHours(item.quantity, me.preferences.hoursFormat) : fmtMoney(item.quantity, item.currency ?? '')}
            </Text>
            {waiting ? (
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
