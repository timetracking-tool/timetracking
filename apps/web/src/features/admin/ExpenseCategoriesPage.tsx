import { ActionIcon, Button, Card, Group, Menu, SegmentedControl, Stack, Table, Text, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconDots, IconPlus } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExpenseCategory, expenseCategory, SaveExpenseCategory } from '@timetrax/shared';
import { useState } from 'react';
import { z } from 'zod';
import { PageHeader } from '@/components/PageHeader';
import { ResponsiveSheet } from '@/components/ResponsiveSheet';
import { ErrorState, LoadingState } from '@/components/States';
import { api, ApiError } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';

const BLANK: SaveExpenseCategory = { name: '', group: null, paidBy: 'self', accountCode: null };

/** I7: add, edit, delete (only when unused). */
export function ExpenseCategoriesPage() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<ExpenseCategory | 'new' | null>(null);
  const query = useQuery({ queryKey: keys.admin.categories, queryFn: () => api('/admin/expense-categories', { schema: z.array(expenseCategory) }) });

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: keys.admin.categories });
    void qc.invalidateQueries({ queryKey: keys.categories });
  };
  const remove = useMutation({
    mutationFn: (c: ExpenseCategory) => api<void>(`/admin/expense-categories/${c.id}`, { method: 'DELETE' }),
    onSuccess: (_, c) => {
      invalidate();
      notifications.show({ message: `Deleted "${c.name}".` });
    },
    onError: (e) => notifications.show({ color: 'red', message: e instanceof ApiError ? e.message : 'Delete failed.' }),
  });

  return (
    <>
      <PageHeader
        title="Expense categories"
        subtitle="What people pick on each expense line."
        actions={
          <Button leftSection={<IconPlus size={16} />} onClick={() => setEditing('new')}>
            Add category
          </Button>
        }
      />
      {query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <Card padding={0}>
          <Table verticalSpacing="sm" highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Name</Table.Th>
                <Table.Th>Group</Table.Th>
                <Table.Th>Usually paid by</Table.Th>
                <Table.Th>Account code</Table.Th>
                <Table.Th ta="right">Used on</Table.Th>
                <Table.Th w={40} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {query.data.map((c) => (
                <Table.Tr key={c.id}>
                  <Table.Td fw={600}>{c.name}</Table.Td>
                  <Table.Td>{c.group ?? '—'}</Table.Td>
                  <Table.Td>{c.paidBy === 'self' ? 'Self' : 'Company'}</Table.Td>
                  <Table.Td>{c.accountCode ?? '—'}</Table.Td>
                  <Table.Td ta="right" className="num">
                    {c.usedOn}
                  </Table.Td>
                  <Table.Td>
                    <Menu position="bottom-end">
                      <Menu.Target>
                        <ActionIcon variant="subtle" color="gray" aria-label={`Actions for ${c.name}`}>
                          <IconDots size={16} />
                        </ActionIcon>
                      </Menu.Target>
                      <Menu.Dropdown>
                        <Menu.Item onClick={() => setEditing(c)}>Edit</Menu.Item>
                        <Menu.Item color="red" disabled={c.usedOn > 0} onClick={() => remove.mutate(c)} title={c.usedOn > 0 ? 'In use, so it can’t be deleted' : undefined}>
                          Delete
                        </Menu.Item>
                      </Menu.Dropdown>
                    </Menu>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Card>
      )}
      <CategorySheet editing={editing} onClose={() => setEditing(null)} onSaved={invalidate} />
    </>
  );
}

function CategorySheet({ editing, onClose, onSaved }: { editing: ExpenseCategory | 'new' | null; onClose: () => void; onSaved: () => void }) {
  const existing = editing && editing !== 'new' ? editing : null;
  const [form, setForm] = useState<SaveExpenseCategory>(BLANK);
  const [openedFor, setOpenedFor] = useState<typeof editing>(null);
  if (editing !== openedFor) {
    setOpenedFor(editing);
    setForm(existing ? { name: existing.name, group: existing.group, paidBy: existing.paidBy, accountCode: existing.accountCode } : BLANK);
  }

  const save = useMutation({
    mutationFn: () =>
      api(existing ? `/admin/expense-categories/${existing.id}` : '/admin/expense-categories', {
        method: existing ? 'PUT' : 'POST',
        body: form,
        schema: expenseCategory,
      }),
    onSuccess: (c) => {
      onSaved();
      notifications.show({ message: `Saved "${c.name}".` });
      onClose();
    },
  });

  return (
    <ResponsiveSheet opened={!!editing} onClose={onClose} title={existing ? 'Edit category' : 'New category'} size="md">
      <Stack>
        <TextInput label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.currentTarget.value })} maxLength={50} data-autofocus />
        <TextInput label="Group" description="Optional, groups the picker (e.g. Travel)." value={form.group ?? ''} onChange={(e) => setForm({ ...form, group: e.currentTarget.value || null })} maxLength={30} />
        <div>
          <Text size="sm" fw={500} mb={4}>
            Usually paid by
          </Text>
          <SegmentedControl
            value={form.paidBy}
            onChange={(v) => setForm({ ...form, paidBy: v as SaveExpenseCategory['paidBy'] })}
            data={[
              { value: 'self', label: 'Self' },
              { value: 'company', label: 'Company' },
            ]}
          />
        </div>
        <TextInput label="Account code" value={form.accountCode ?? ''} onChange={(e) => setForm({ ...form, accountCode: e.currentTarget.value || null })} maxLength={100} />
        {save.error && (
          <Text size="sm" c="red">
            {save.error instanceof ApiError ? save.error.message : 'Something went wrong.'}
          </Text>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!form.name.trim()}>
            Save
          </Button>
        </Group>
      </Stack>
    </ResponsiveSheet>
  );
}
