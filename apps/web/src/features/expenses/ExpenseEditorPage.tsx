import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Grid,
  Group,
  Menu,
  NumberInput,
  SegmentedControl,
  Select,
  Stack,
  Table,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconAlertTriangle, IconDots, IconPlus, IconSparkles } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExpenseLineInput, ExpenseReceipt, ExpenseReport, isWeekend, PaidBy, ReadReceiptsResult, weekDays } from '@timetrax/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApprovalTimeline } from '@/components/ApprovalTimeline';
import { PageHeader } from '@/components/PageHeader';
import { RecallButton } from '@/components/RecallButton';
import { ResponsiveSheet } from '@/components/ResponsiveSheet';
import { ErrorState, LoadingState } from '@/components/States';
import { StatusBadge } from '@/components/StatusBadge';
import { WeekLabel } from '@/components/WeekLabel';
import { api, ApiError } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { fmtDay, fmtMoney } from '@/lib/format';
import { useCurrencies, useExpenseCategories } from '@/lib/reference';
import { useIsPhone } from '@/lib/responsive';
import { categoryOptions } from './categoryOptions';
import { DraftLine, FillLinesSheet, isComplete, toLine } from './FillLinesSheet';
import { ReceiptsCard } from './Receipts';

interface Draft {
  description: string;
  currency: string;
  conversionRate: number | null;
  lines: DraftLine[];
}

const plain = ({ source: _, ...line }: DraftLine): ExpenseLineInput => line;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Marks a line filled from a receipt; "Check" when the reader was unsure. */
function SourceMark({ line }: { line: DraftLine }) {
  if (!line.source) return null;
  return (
    <Tooltip label={`From ${line.source.fileName}. Not saved yet.`}>
      <Group gap={4} wrap="nowrap" component="span" style={{ display: 'inline-flex', verticalAlign: 'middle' }}>
        <IconSparkles size={14} color="var(--mantine-color-trax-6)" aria-label="From a receipt" />
        {line.source.confidence !== 'high' && (
          <Badge size="xs" variant="light" color={line.source.confidence === 'low' ? 'orange' : 'gray'}>
            Check
          </Badge>
        )}
      </Group>
    </Tooltip>
  );
}

const toDraft = (r: ExpenseReport): Draft => ({
  description: r.description,
  currency: r.currency,
  conversionRate: r.conversionRate,
  lines: r.lines.map(({ date, categoryId, paidBy, amount, description }) => ({ date, categoryId, paidBy, amount, description })),
});

/** D2 editor for Draft/Rejected reports; D6 read-only view with timeline otherwise. */
export function ExpenseEditorPage() {
  const id = Number(useParams().id);
  const query = useQuery({ queryKey: keys.expense(id), queryFn: () => api<ExpenseReport>(`/expense-reports/${id}`), enabled: id > 0 });
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  return <Editor key={query.data.id} report={query.data} />;
}

function Editor({ report }: { report: ExpenseReport }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const phone = useIsPhone();
  const categories = useExpenseCategories();
  const currencies = useCurrencies();
  const editable = report.allowedActions.includes('save');
  const [draft, setDraft] = useState<Draft>(() => toDraft(report));
  const [dirty, setDirty] = useState(false);
  const [lineSheet, setLineSheet] = useState<{ index: number | null } | null>(null);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [fillOpen, setFillOpen] = useState(false);
  const [readIds, setReadIds] = useState<Set<number>>(() => new Set());
  const [preread, setPreread] = useState<ReadReceiptsResult | null>(null);
  // Latest lines for the duplicate check when a read starts after an upload.
  const draftRef = useRef(draft.lines);
  draftRef.current = draft.lines;
  const catName = (id: number) => categories.data?.find((c) => c.id === id)?.name ?? '…';
  const needsRate = draft.currency !== report.expenseCurrency;

  const update = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
  };

  const refresh = (r: ExpenseReport) => {
    qc.setQueryData(keys.expense(r.id), r);
    void qc.invalidateQueries({ queryKey: ['expenses'] });
    void qc.invalidateQueries({ queryKey: keys.home });
  };

  const save = useMutation({
    mutationFn: () =>
      api<ExpenseReport>(`/expense-reports/${report.id}`, {
        method: 'PUT',
        body: { ...draft, lines: draft.lines.map(plain), conversionRate: needsRate ? draft.conversionRate : null },
      }),
    onSuccess: (r) => {
      refresh(r);
      setDraft((d) => ({ ...d, lines: d.lines.map(plain) }));
      setDirty(false);
      notifications.show({ message: 'Saved.' });
    },
  });
  const submit = useMutation({
    mutationFn: async () => {
      if (dirty) await save.mutateAsync();
      return api<ExpenseReport>(`/expense-reports/${report.id}/submit`, { method: 'POST' });
    },
    onSuccess: (r) => {
      refresh(r);
      setSubmitOpen(false);
      notifications.show({ color: 'green', title: 'Submitted', message: `Sent to ${r.status.nextApprover}.` });
    },
  });
  const remove = useMutation({
    mutationFn: () => api<void>(`/expense-reports/${report.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['expenses'] });
      notifications.show({ message: 'Draft deleted.' });
      navigate('/expenses');
    },
  });

  // Reads receipts as they are uploaded: complete lines join the draft, the rest open for review.
  const autoFill = useMutation({
    mutationFn: (added: ExpenseReceipt[]) =>
      api<ReadReceiptsResult>(`/expense-reports/${report.id}/receipts/read`, {
        method: 'POST',
        body: { receiptIds: added.map((r) => r.id), lines: draftRef.current.map(plain) },
      }),
    onSuccess: (res, added) => {
      setReadIds((s) => new Set([...s, ...added.map((r) => r.id)]));
      const ready = res.suggestions.filter(isComplete);
      const pending = res.suggestions.filter((s) => !isComplete(s));
      if (ready.length) {
        setDraft((d) => ({ ...d, lines: [...d.lines, ...ready.map(toLine)] }));
        setDirty(true);
        notifications.show({ message: `${plural(ready.length, 'line', 'lines')} added from receipts. Save to keep them.` });
      }
      if (pending.length) {
        setPreread({ suggestions: pending, skipped: res.skipped });
        setFillOpen(true);
      } else {
        res.skipped.forEach((s) => notifications.show({ color: 'orange', message: `${s.fileName}: ${s.reason}` }));
      }
    },
    onError: () => notifications.show({ color: 'orange', message: 'Receipts could not be read. Use Fill lines to try again.' }),
  });
  const canAutoFill = editable && report.receiptReader;

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => dirty && e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const total = draft.lines.reduce((s, l) => s + l.amount, 0);
  const reimbursable = draft.lines.filter((l) => l.paidBy === 'self').reduce((s, l) => s + l.amount, 0);
  const rate = needsRate ? draft.conversionRate : null;
  const hints = useMemo(() => {
    const h: string[] = [];
    draft.lines.forEach((l) => isWeekend(l.date) && h.push(`${catName(l.categoryId)} on ${fmtDay(l.date)} is on a weekend.`));
    const seen = new Set<string>();
    draft.lines.forEach((l) => {
      const k = `${l.date}:${l.amount}`;
      if (seen.has(k)) h.push(`Possible duplicate: ${l.amount} on ${fmtDay(l.date)}.`);
      seen.add(k);
    });
    return h;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.lines, categories.data]);
  const error = save.error ?? submit.error ?? remove.error;

  const linesTable = phone ? (
    <Stack gap="xs">
      {draft.lines.map((l, i) => (
        <Card key={i} padding="sm" onClick={() => editable && setLineSheet({ index: i })} style={{ cursor: editable ? 'pointer' : undefined }}>
          <Group justify="space-between">
            <Group gap={6} wrap="nowrap">
              <Text size="sm" fw={600}>
                {fmtDay(l.date)} · {catName(l.categoryId)}
              </Text>
              <SourceMark line={l} />
            </Group>
            <Text fw={600} className="num">
              {fmtMoney(l.amount, draft.currency)}
            </Text>
          </Group>
          <Text size="xs" c="dimmed">
            Paid by {l.paidBy === 'self' ? 'you' : 'the company'}
            {l.description && ` · ${l.description}`}
          </Text>
        </Card>
      ))}
    </Stack>
  ) : (
    <Table verticalSpacing="xs" highlightOnHover={editable}>
      <Table.Thead>
        <Table.Tr>
          <Table.Th>Date</Table.Th>
          <Table.Th>Category</Table.Th>
          <Table.Th>Paid by</Table.Th>
          <Table.Th>Description</Table.Th>
          <Table.Th ta="right">Amount</Table.Th>
          {editable && <Table.Th w={40} />}
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {draft.lines.map((l, i) => (
          <Table.Tr key={i}>
            <Table.Td>
              <Group gap={6} wrap="nowrap">
                {fmtDay(l.date)}
                <SourceMark line={l} />
              </Group>
            </Table.Td>
            <Table.Td>{catName(l.categoryId)}</Table.Td>
            <Table.Td>{l.paidBy === 'self' ? 'Self' : 'Company'}</Table.Td>
            <Table.Td>
              <Text size="sm" truncate maw={240}>
                {l.description}
              </Text>
            </Table.Td>
            <Table.Td ta="right" className="num">
              {l.amount.toFixed(2)}
            </Table.Td>
            {editable && (
              <Table.Td>
                <Menu position="bottom-end">
                  <Menu.Target>
                    <ActionIcon variant="subtle" color="gray" aria-label="Line actions">
                      <IconDots size={16} />
                    </ActionIcon>
                  </Menu.Target>
                  <Menu.Dropdown>
                    <Menu.Item onClick={() => setLineSheet({ index: i })}>Edit</Menu.Item>
                    <Menu.Item onClick={() => update({ lines: [...draft.lines.slice(0, i + 1), { ...l }, ...draft.lines.slice(i + 1)] })}>Duplicate</Menu.Item>
                    <Menu.Item color="red" onClick={() => update({ lines: draft.lines.filter((_, j) => j !== i) })}>
                      Delete
                    </Menu.Item>
                  </Menu.Dropdown>
                </Menu>
              </Table.Td>
            )}
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );

  const receiptsCard = (
    <ReceiptsCard
      report={report}
      onFillLines={() => {
        setPreread(null);
        setFillOpen(true);
      }}
      onUploaded={canAutoFill ? (added) => autoFill.mutate(added) : undefined}
      reading={autoFill.isPending}
    />
  );

  return (
    <>
      <PageHeader
        title={`${report.projectName}`}
        subtitle={<WeekLabel weekStart={report.weekStart} />}
        badge={<StatusBadge status={report.status} />}
        back="/expenses"
        actions={
          <Group gap="sm">
            <Button variant="subtle" component={Link} to={`/time/${report.weekStart}`}>
              Week's timesheet
            </Button>
            {report.allowedActions.includes('recall') && (
              <RecallButton<ExpenseReport>
                path={`/expense-reports/${report.id}/recall`}
                onRecalled={(r) => {
                  refresh(r);
                  void qc.invalidateQueries({ queryKey: ['approvals'] });
                }}
              />
            )}
          </Group>
        }
      />
      {report.status.status === 'rejected' && report.rejectComments && (
        <Alert color="red" title="Sent back" mb="md">
          {report.rejectComments} Fix the report, then submit it again.
        </Alert>
      )}
      {error && (
        <Alert color="red" mb="md">
          {error instanceof ApiError ? error.message : 'Something went wrong.'}
        </Alert>
      )}
      <Grid gutter="md">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <Stack>
            <Card>
              <Stack gap="sm">
                <TextInput label="Description" value={draft.description} onChange={(e) => update({ description: e.currentTarget.value })} readOnly={!editable} maxLength={100} />
                <Group align="flex-end" grow={phone}>
                  <Select
                    label="Currency"
                    data={(currencies.data ?? []).map((c) => c.code)}
                    value={draft.currency}
                    onChange={(v) => v && update({ currency: v })}
                    readOnly={!editable}
                    w={140}
                  />
                  {needsRate && (
                    <NumberInput
                      label={`1 ${report.expenseCurrency} = ? ${draft.currency}`}
                      value={draft.conversionRate ?? ''}
                      onChange={(v) => update({ conversionRate: typeof v === 'number' ? v : null })}
                      decimalScale={2}
                      min={0}
                      hideControls
                      readOnly={!editable}
                      w={180}
                      error={editable && !draft.conversionRate ? 'Enter the rate' : undefined}
                    />
                  )}
                </Group>
                <Text size="sm">
                  Total <b className="num">{fmtMoney(total, draft.currency)}</b>
                  {rate ? <> → <b className="num">{fmtMoney(total / rate, report.expenseCurrency)}</b></> : null}
                  {' · '}Reimbursable to you <b className="num">{fmtMoney(reimbursable, draft.currency)}</b>
                </Text>
                {report.externalLink && (
                  <Anchor href={report.externalLink} target="_blank" size="sm">
                    Receipts link
                  </Anchor>
                )}
              </Stack>
            </Card>
            <Card padding={phone ? 'sm' : 0}>
              {draft.lines.length ? linesTable : <Text c="dimmed" size="sm" p="md">No lines yet. Add one for each receipt.</Text>}
              {editable && (
                <Group p={phone ? 0 : 'sm'} pt="sm">
                  <Button variant="light" leftSection={<IconPlus size={16} />} onClick={() => setLineSheet({ index: null })}>
                    Add line
                  </Button>
                </Group>
              )}
            </Card>
            {phone && receiptsCard}
            {hints.map((h) => (
              <Alert key={h} color="orange" icon={<IconAlertTriangle />} p="xs">
                {h}
              </Alert>
            ))}
            {editable && (
              <Group justify="space-between">
                {report.allowedActions.includes('delete') ? (
                  <Button variant="subtle" color="red" onClick={() => setDeleteOpen(true)}>
                    Delete draft
                  </Button>
                ) : (
                  <span />
                )}
                <Group>
                  <Button variant="default" onClick={() => save.mutate()} loading={save.isPending} disabled={!dirty}>
                    Save
                  </Button>
                  <Button onClick={() => setSubmitOpen(true)} disabled={!draft.lines.length || (needsRate && !draft.conversionRate)}>
                    Review & submit
                  </Button>
                </Group>
              </Group>
            )}
          </Stack>
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 4 }}>
          <Stack>
            {!phone && receiptsCard}
            {report.timeline.length > 0 && (
              <Card>
                <Text fw={600} mb="md">
                  Approval
                </Text>
                <ApprovalTimeline steps={report.timeline} />
              </Card>
            )}
          </Stack>
        </Grid.Col>
      </Grid>

      <LineSheet
        opened={!!lineSheet}
        line={lineSheet?.index != null ? draft.lines[lineSheet.index] : undefined}
        days={weekDays(report.weekStart)}
        currency={draft.currency}
        onClose={() => setLineSheet(null)}
        onSave={(line, another) => {
          const lines = [...draft.lines];
          if (lineSheet?.index != null) lines[lineSheet.index] = plain(line);
          else lines.push(line);
          update({ lines });
          if (!another) setLineSheet(null);
        }}
      />

      <FillLinesSheet
        opened={fillOpen}
        reportId={report.id}
        receipts={report.receipts}
        days={weekDays(report.weekStart)}
        currency={draft.currency}
        readIds={readIds}
        lines={draft.lines.map(plain)}
        preread={preread}
        onClose={() => {
          setFillOpen(false);
          setPreread(null);
        }}
        onRead={(ids) => setReadIds((s) => new Set([...s, ...ids]))}
        onAdd={(lines) => {
          setDraft((d) => ({ ...d, lines: [...d.lines, ...lines] }));
          setDirty(true);
          notifications.show({ message: `${plural(lines.length, 'line', 'lines')} added. Save to keep them.` });
        }}
      />

      <ResponsiveSheet opened={submitOpen} onClose={() => setSubmitOpen(false)} title="Submit expense" size="md">
        <Stack>
          <Text>
            {draft.lines.length} {draft.lines.length === 1 ? 'line' : 'lines'} · <b>{fmtMoney(total, draft.currency)}</b>
          </Text>
          <Text size="sm" c="dimmed">
            Goes to: {report.route.length ? report.route.map((r) => r.name).join(' → ') : 'no approver set. Contact your admin.'}
          </Text>
          {hints.map((h) => (
            <Text key={h} size="sm" c="var(--tt-warning)">
              ⚠ {h}
            </Text>
          ))}
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setSubmitOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => submit.mutate()} loading={submit.isPending} disabled={!report.route.length}>
              Submit report
            </Button>
          </Group>
        </Stack>
      </ResponsiveSheet>

      <ResponsiveSheet opened={deleteOpen} onClose={() => setDeleteOpen(false)} title="Delete this draft?" size="md">
        <Stack>
          <Text size="sm">
            {draft.lines.length} {draft.lines.length === 1 ? 'line' : 'lines'} and {report.receipts.length} {report.receipts.length === 1 ? 'receipt' : 'receipts'} are removed. This can't be undone.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button color="red" onClick={() => remove.mutate()} loading={remove.isPending}>
              Delete draft
            </Button>
          </Group>
        </Stack>
      </ResponsiveSheet>
    </>
  );
}

/** D3: one expense line; "Add another" keeps date and category for quick entry. */
function LineSheet({
  opened,
  line,
  days,
  currency,
  onClose,
  onSave,
}: {
  opened: boolean;
  line?: ExpenseLineInput;
  days: string[];
  currency: string;
  onClose: () => void;
  onSave: (line: ExpenseLineInput, another: boolean) => void;
}) {
  const categories = useExpenseCategories();
  const blank = (): Partial<ExpenseLineInput> => ({ date: days[0], paidBy: 'self', description: '' });
  const [form, setForm] = useState<Partial<ExpenseLineInput>>(line ?? blank());
  useEffect(() => setForm(line ?? blank()), [line, opened]); // eslint-disable-line react-hooks/exhaustive-deps
  const category = categories.data?.find((c) => c.id === form.categoryId);
  const needsDesc = category?.name === 'Other' && !form.description?.trim();
  const valid = form.date && form.categoryId && form.amount && form.amount > 0 && form.paidBy && !needsDesc;

  const save = (another: boolean) => {
    if (!valid) return;
    onSave(form as ExpenseLineInput, another);
    if (another) setForm({ date: form.date, categoryId: form.categoryId, paidBy: form.paidBy, description: '' });
  };

  return (
    <ResponsiveSheet opened={opened} onClose={onClose} title={line ? 'Edit expense line' : 'New expense line'} size="md">
      <Stack>
        <Select label="Date" data={days.map((d) => ({ value: d, label: fmtDay(d) }))} value={form.date ?? null} onChange={(v) => v && setForm({ ...form, date: v })} allowDeselect={false} />
        <Select
          label="Category"
          data={categoryOptions(categories.data ?? [])}
          value={form.categoryId ? String(form.categoryId) : null}
          onChange={(v) => {
            const c = categories.data?.find((x) => x.id === Number(v));
            setForm({ ...form, categoryId: Number(v), paidBy: c?.defaultPaidBy ?? form.paidBy });
          }}
          searchable
        />
        <div>
          <Text size="sm" fw={500} mb={4}>
            Paid by
          </Text>
          <SegmentedControl
            value={form.paidBy ?? 'self'}
            onChange={(v) => setForm({ ...form, paidBy: v as PaidBy })}
            data={[
              { value: 'self', label: 'Self' },
              { value: 'company', label: 'Company' },
            ]}
          />
        </div>
        <NumberInput
          label={`Amount (${currency})`}
          value={form.amount ?? ''}
          onChange={(v) => setForm({ ...form, amount: typeof v === 'number' ? v : undefined })}
          decimalScale={2}
          fixedDecimalScale
          min={0}
          hideControls
          inputMode="decimal"
        />
        <Textarea
          label="Description"
          value={form.description ?? ''}
          onChange={(e) => setForm({ ...form, description: e.currentTarget.value })}
          maxLength={2000}
          autosize
          minRows={2}
          error={needsDesc ? 'Say what this was for.' : undefined}
        />
        <Group justify="space-between">
          {!line ? (
            <Button variant="default" onClick={() => save(true)} disabled={!valid}>
              Add another
            </Button>
          ) : (
            <span />
          )}
          <Button onClick={() => save(false)} disabled={!valid}>
            Save line
          </Button>
        </Group>
      </Stack>
    </ResponsiveSheet>
  );
}
