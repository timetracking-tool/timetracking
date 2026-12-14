import { Alert, Button, Card, Group, Select, Stack, Text, TextInput } from '@mantine/core';
import { useMutation, useQuery } from '@tanstack/react-query';
import { addDays, ExpenseReport, isValidWeekStart, todayIso, WeekView, weekStartOf } from '@timetrax/shared';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PageHeader } from '@/components/PageHeader';
import { LoadingState } from '@/components/States';
import { api, ApiError } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { fmtWeek } from '@/lib/format';
import { useCurrencies } from '@/lib/reference';

/** Start a report for one project and week (one report per project, person and week). */
export function NewExpensePage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const thisWeek = weekStartOf(todayIso());
  const [week, setWeek] = useState(isValidWeekStart(params.get('week') ?? '') ? params.get('week')! : thisWeek);
  const [projectId, setProjectId] = useState<string | null>(params.get('project'));
  const [description, setDescription] = useState('');
  const [currency, setCurrency] = useState<string | null>('USD');
  const weekQuery = useQuery({ queryKey: keys.week(week), queryFn: () => api<WeekView>(`/weeks/${week}`) });
  const currencies = useCurrencies();

  const create = useMutation({
    mutationFn: () => api<ExpenseReport>('/expense-reports', { method: 'POST', body: { projectId: Number(projectId), weekStart: week, description, currency } }),
    onSuccess: (r) => navigate(`/expenses/${r.id}`, { replace: true }),
    onError: (e) => {
      const existing = e instanceof ApiError && e.kind === 'conflict' ? e.fieldErrors.find((f) => f.path === 'id')?.message : undefined;
      if (existing) navigate(`/expenses/${existing}`, { replace: true });
    },
  });

  const projects = (weekQuery.data?.projects ?? []).filter((p) => p.allowsExpenses);
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(thisWeek, -7 * i));

  return (
    <Stack maw={560} mx="auto">
      <PageHeader title="New expense report" back="/expenses" />
      <Card>
        <Stack>
          <Select label="Week" data={weeks.map((w) => ({ value: w, label: fmtWeek(w) }))} value={week} onChange={(v) => v && setWeek(v)} allowDeselect={false} />
          {weekQuery.isPending ? (
            <LoadingState rows={1} />
          ) : (
            <Select
              label="Project"
              placeholder={projects.length ? 'Choose a project' : 'None of your projects allow expenses'}
              data={projects.map((p) => ({ value: String(p.projectId), label: `${p.customerName} · ${p.projectName}` }))}
              value={projectId}
              onChange={setProjectId}
              disabled={!projects.length}
            />
          )}
          <TextInput label="Description" placeholder="e.g. Site visit, Dec" value={description} onChange={(e) => setDescription(e.currentTarget.value)} maxLength={100} required />
          <Select
            label="Currency of the receipts"
            data={(currencies.data ?? []).map((c) => ({ value: c.code, label: `${c.code} · ${c.description}` }))}
            value={currency}
            onChange={setCurrency}
            searchable
          />
          {create.error && !(create.error instanceof ApiError && create.error.kind === 'conflict') && (
            <Alert color="red">{create.error.message}</Alert>
          )}
          <Text size="xs" c="dimmed">
            You add lines on the next screen.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => navigate('/expenses')}>
              Cancel
            </Button>
            <Button onClick={() => create.mutate()} loading={create.isPending} disabled={!projectId || !description.trim() || !currency}>
              Create report
            </Button>
          </Group>
        </Stack>
      </Card>
    </Stack>
  );
}
