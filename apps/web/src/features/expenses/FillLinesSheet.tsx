import { Alert, Badge, Button, Card, Checkbox, Grid, Group, NumberInput, SegmentedControl, Select, Stack, Text, TextInput } from '@mantine/core';
import { useMutation } from '@tanstack/react-query';
import { ExpenseLineInput, ExpenseReceipt, PaidBy, ReadReceiptsResult, ReceiptSuggestion } from '@timetrax/shared';
import { useEffect, useState } from 'react';
import { ResponsiveSheet } from '@/components/ResponsiveSheet';
import { api, errorText } from '@/lib/api/client';
import { fmtDay } from '@/lib/format';
import { useExpenseCategories } from '@/lib/reference';
import { categoryOptions } from './categoryOptions';

interface Row extends ReceiptSuggestion {
  checked: boolean;
}

const rowValid = (r: Row) => !!r.date && !!r.categoryId && r.amount > 0;

/** A suggestion complete enough to become a line without a choice from the person. */
export const isComplete = (s: ReceiptSuggestion) => !!s.date && !!s.categoryId && s.amount > 0 && !s.duplicate;

/** A line in the editor's draft; `source` marks one filled from a receipt and not yet saved. */
export type DraftLine = ExpenseLineInput & { source?: { fileName: string; confidence: ReceiptSuggestion['confidence'] } };

export const toLine = (s: ReceiptSuggestion): DraftLine => ({
  date: s.date!,
  categoryId: s.categoryId!,
  paidBy: s.paidBy,
  amount: s.amount,
  description: s.description,
  source: { fileName: s.fileName, confidence: s.confidence },
});

/** D4: reads receipts with AI and proposes lines. Nothing is added until the person confirms. */
export function FillLinesSheet({
  opened,
  reportId,
  receipts,
  days,
  currency,
  readIds,
  lines,
  preread,
  onClose,
  onRead,
  onAdd,
}: {
  opened: boolean;
  reportId: number;
  receipts: ExpenseReceipt[];
  days: string[];
  currency: string;
  /** Receipts already read in this session; not pre-selected again. */
  readIds: Set<number>;
  /** The editor's current lines, checked for duplicates. */
  lines: ExpenseLineInput[];
  /** Results already read (after an upload): opens on the review step with every line selected. */
  preread?: ReadReceiptsResult | null;
  onClose: () => void;
  onRead: (ids: number[]) => void;
  onAdd: (lines: DraftLine[]) => void;
}) {
  const categories = useExpenseCategories();
  const [selected, setSelected] = useState<number[]>([]);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [skipped, setSkipped] = useState<ReadReceiptsResult['skipped']>([]);

  useEffect(() => {
    if (!opened) return;
    if (preread) {
      setRows(preread.suggestions.map((s) => ({ ...s, checked: !s.duplicate })));
      setSkipped(preread.skipped);
      return;
    }
    const fresh = receipts.filter((r) => !readIds.has(r.id)).map((r) => r.id);
    setSelected(fresh.length ? fresh : receipts.map((r) => r.id));
    setRows(null);
    setSkipped([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened]);

  const read = useMutation({
    mutationFn: () => api<ReadReceiptsResult>(`/expense-reports/${reportId}/receipts/read`, { method: 'POST', body: { receiptIds: selected, lines } }),
    onSuccess: (res) => {
      onRead(selected);
      setRows(res.suggestions.map((s) => ({ ...s, checked: isComplete(s) })));
      setSkipped(res.skipped);
    },
  });

  const patch = (i: number, p: Partial<Row>) => setRows((rs) => rs!.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const chosen = rows?.filter((r) => r.checked) ?? [];
  const canAdd = chosen.length > 0 && chosen.every(rowValid);
  const dayOptions = days.map((d) => ({ value: d, label: fmtDay(d) }));

  const add = () => {
    onAdd(chosen.map(toLine));
    onClose();
  };

  return (
    <ResponsiveSheet opened={opened} onClose={onClose} title="Fill lines from receipts" size="xl">
      {!rows ? (
        <Stack>
          <Text size="sm">Select the receipts to read.</Text>
          <Stack gap="xs">
            {receipts.map((r) => (
              <Checkbox
                key={r.id}
                label={r.fileName}
                checked={selected.includes(r.id)}
                onChange={(e) => {
                  const on = e.currentTarget.checked;
                  setSelected((s) => (on ? [...s, r.id] : s.filter((x) => x !== r.id)));
                }}
              />
            ))}
          </Stack>
          <Text size="xs" c="dimmed">
            Note: Receipts are read by AI. Check each line before adding it.
          </Text>
          {read.error && <Alert color="red">{errorText(read.error)}</Alert>}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={() => read.mutate()} loading={read.isPending} disabled={!selected.length}>
              Read {selected.length} {selected.length === 1 ? 'receipt' : 'receipts'}
            </Button>
          </Group>
        </Stack>
      ) : (
        <Stack>
          {preread && rows.length > 0 && <Text size="sm" c="dimmed">Note: These lines need a choice before they can be added.</Text>}
          {skipped.map((s) => (
            <Alert key={s.receiptId} color="orange" p="xs">
              {s.fileName}: {s.reason}
            </Alert>
          ))}
          {!rows.length && <Text size="sm">No lines found.</Text>}
          {rows.map((r, i) => (
            <Card key={i} withBorder padding="sm" opacity={r.checked ? 1 : 0.6}>
              <Group justify="space-between" mb="xs" wrap="nowrap">
                <Checkbox
                  label={<Text size="sm" fw={600} truncate>{r.fileName}</Text>}
                  checked={r.checked}
                  onChange={(e) => patch(i, { checked: e.currentTarget.checked })}
                  aria-label={`Add line from ${r.fileName}`}
                />
                <Group gap={4} wrap="nowrap">
                  {r.duplicate && (
                    <Badge color="red" variant="light">
                      Possible duplicate
                    </Badge>
                  )}
                  {r.confidence !== 'high' && (
                    <Badge color={r.confidence === 'low' ? 'orange' : 'gray'} variant="light">
                      {r.confidence === 'low' ? 'Low confidence' : 'Check'}
                    </Badge>
                  )}
                </Group>
              </Group>
              <Grid gutter="xs">
                <Grid.Col span={{ base: 6, sm: 3 }}>
                  <Select
                    label="Date"
                    size="xs"
                    data={dayOptions}
                    value={r.date}
                    onChange={(v) => patch(i, { date: v })}
                    error={r.checked && !r.date ? 'Required' : undefined}
                    allowDeselect={false}
                  />
                </Grid.Col>
                <Grid.Col span={{ base: 6, sm: 3 }}>
                  <Select
                    label="Category"
                    size="xs"
                    data={categoryOptions(categories.data ?? [])}
                    value={r.categoryId ? String(r.categoryId) : null}
                    onChange={(v) => {
                      const c = categories.data?.find((x) => x.id === Number(v));
                      patch(i, { categoryId: v ? Number(v) : null, paidBy: c?.defaultPaidBy ?? r.paidBy });
                    }}
                    error={r.checked && !r.categoryId ? 'Required' : undefined}
                    searchable
                  />
                </Grid.Col>
                <Grid.Col span={{ base: 6, sm: 3 }}>
                  <NumberInput
                    label={`Amount (${currency})`}
                    size="xs"
                    value={r.amount}
                    onChange={(v) => patch(i, { amount: typeof v === 'number' ? v : 0 })}
                    decimalScale={2}
                    fixedDecimalScale
                    min={0}
                    hideControls
                    inputMode="decimal"
                  />
                </Grid.Col>
                <Grid.Col span={{ base: 6, sm: 3 }}>
                  <Text size="xs" fw={500} mb={2}>
                    Paid by
                  </Text>
                  <SegmentedControl
                    size="xs"
                    fullWidth
                    value={r.paidBy}
                    onChange={(v) => patch(i, { paidBy: v as PaidBy })}
                    data={[
                      { value: 'self', label: 'Self' },
                      { value: 'company', label: 'Company' },
                    ]}
                  />
                </Grid.Col>
                <Grid.Col span={12}>
                  <TextInput label="Description" size="xs" value={r.description} onChange={(e) => patch(i, { description: e.currentTarget.value })} maxLength={2000} />
                </Grid.Col>
              </Grid>
              {r.duplicate && (
                <Text size="xs" c="var(--tt-danger)" mt={4}>
                  {r.duplicate}
                </Text>
              )}
              {r.warnings.map((w) => (
                <Text key={w} size="xs" c="var(--tt-warning)" mt={4}>
                  {w}
                </Text>
              ))}
            </Card>
          ))}
          <Group justify="space-between">
            <Button variant="subtle" onClick={() => setRows(null)}>
              Back
            </Button>
            <Group>
              <Button variant="default" onClick={onClose}>
                Cancel
              </Button>
              <Button onClick={add} disabled={!canAdd}>
                Add {chosen.length} {chosen.length === 1 ? 'line' : 'lines'}
              </Button>
            </Group>
          </Group>
        </Stack>
      )}
    </ResponsiveSheet>
  );
}
