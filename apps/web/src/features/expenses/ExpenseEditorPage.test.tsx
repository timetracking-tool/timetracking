import type { ExpenseReceipt, ExpenseReport, ReceiptSuggestion } from '@timetrax/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { mockApi, renderWithProviders } from '@/test/render';
import { ExpenseEditorPage } from './ExpenseEditorPage';

const report = (overrides: Partial<ExpenseReport> = {}): ExpenseReport => ({
  id: 5,
  projectId: 7,
  projectName: 'Project 7',
  customerName: 'Acme Water',
  weekStart: '2026-12-07',
  weekEnd: '2026-12-13',
  description: 'Site visit',
  currency: 'USD',
  expenseCurrency: 'USD',
  conversionRate: null,
  total: 42.5,
  convertedTotal: 42.5,
  reimbursable: 42.5,
  status: { status: 'draft', code: 10, paid: false, step: null, steps: 1, nextApprover: null },
  rejectComments: null,
  externalLink: null,
  receipts: [],
  canEditReceipts: true,
  receiptReader: false,
  lines: [{ date: '2026-12-08', categoryId: 1, categoryName: 'Taxi', paidBy: 'self', amount: 42.5, description: 'Airport' }],
  route: [{ id: 'jbloggs', name: 'Joe Bloggs' }],
  timeline: [],
  allowedActions: ['save', 'submit', 'delete'],
  ...overrides,
});

function setup(r: ExpenseReport, routes: Record<string, unknown> = {}) {
  const calls = mockApi({
    ...routes,
    [`GET /expense-reports/${r.id}`]: r,
    [`DELETE /expense-reports/${r.id}`]: () => ({ status: 204 }),
    'GET /reference/expense-categories': [{ id: 1, name: 'Taxi', group: null, defaultPaidBy: 'self' }],
    'GET /reference/currencies': [{ code: 'USD', description: 'US dollar', base: true }],
  });
  const view = renderWithProviders(<ExpenseEditorPage />, { route: `/expenses/${r.id}`, path: '/expenses/:id' });
  return { calls, user: userEvent.setup(), view };
}

const deletes = (calls: { method: string }[]) => calls.filter((c) => c.method === 'DELETE').length;

describe('Expense editor: Delete draft', () => {
  it('asks before deleting, and Cancel keeps the report', async () => {
    const { calls, user } = setup(report());
    await user.click(await screen.findByRole('button', { name: 'Delete draft' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete this draft?' });
    expect(dialog).toHaveTextContent("1 line and 0 receipts are removed. This can't be undone.");
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(deletes(calls)).toBe(0);
  });

  it('deletes after confirming and leaves the page', async () => {
    const { calls, user } = setup(report());
    await user.click(await screen.findByRole('button', { name: 'Delete draft' }));
    await screen.findByRole('dialog', { name: 'Delete this draft?' });
    const buttons = screen.getAllByRole('button', { name: 'Delete draft' });
    await user.click(buttons.at(-1)!);
    expect(await screen.findByText('Navigated away')).toBeInTheDocument();
    expect(deletes(calls)).toBe(1);
  });

  it('is not offered once a report has been submitted (recalled drafts keep their history)', async () => {
    setup(report({ allowedActions: ['save', 'submit'] }));
    await screen.findByRole('button', { name: /Review & submit/ });
    expect(screen.queryByRole('button', { name: 'Delete draft' })).not.toBeInTheDocument();
  });

  it('shows Recall instead of editing while waiting for the first approver', async () => {
    setup(report({ status: { status: 'submitted', code: 20, paid: false, step: 1, steps: 1, nextApprover: 'Joe Bloggs' }, allowedActions: ['recall'] }));
    expect(await screen.findByRole('button', { name: 'Recall' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Review & submit/ })).not.toBeInTheDocument();
  });
});

const receipt: ExpenseReceipt = { id: 31, fileName: 'taxi.jpg', contentType: 'image/jpeg', size: 2048, uploadedAt: null, previewable: false };
const suggestion = (overrides: Partial<ReceiptSuggestion> = {}): ReceiptSuggestion => ({
  receiptId: 31,
  fileName: 'taxi.jpg',
  date: '2026-12-09',
  receiptDate: '2026-12-09',
  categoryId: 1,
  paidBy: 'self',
  amount: 18.4,
  currency: 'USD',
  description: 'Taxi, hotel to client site',
  confidence: 'high',
  duplicate: null,
  warnings: [],
  ...overrides,
});

async function uploadReceipt(suggestions: ReceiptSuggestion[], reader = true) {
  const ctx = setup(report({ receiptReader: reader }), {
    'POST /expense-reports/5/receipts': [receipt],
    'POST /expense-reports/5/receipts/read': { suggestions, skipped: [] },
    'PUT /expense-reports/5': report(),
  });
  await screen.findByRole('button', { name: /Review & submit/ });
  const input = ctx.view.container.querySelector<HTMLInputElement>('input[type=file]')!;
  await ctx.user.upload(input, new File(['x'], 'taxi.jpg', { type: 'image/jpeg' }));
  return ctx;
}

describe('Expense editor: lines from uploaded receipts', () => {
  it('adds complete lines after upload, marks them, and saves them without the mark', async () => {
    const { calls, user } = await uploadReceipt([suggestion(), suggestion({ amount: 7, description: 'Coffee', confidence: 'low' })]);
    expect(await screen.findByText('2 lines added from receipts. Save to keep them.')).toBeInTheDocument();
    expect(screen.getByText('Taxi, hotel to client site')).toBeInTheDocument();
    expect(screen.getAllByLabelText('From a receipt')).toHaveLength(2);
    expect(screen.getByText('Check')).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/read'))?.body).toMatchObject({ receiptIds: [31] });

    await user.click(screen.getByRole('button', { name: 'Save' }));
    const put = calls.find((c) => c.method === 'PUT')!.body as { lines: object[] };
    expect(put.lines).toHaveLength(3);
    expect(put.lines.every((l) => !('source' in l))).toBe(true);
  });

  it('opens the review sheet for lines that need a choice', async () => {
    await uploadReceipt([suggestion({ categoryId: null, warnings: ['Choose a category.'] })]);
    const dialog = await screen.findByRole('dialog', { name: 'Fill lines from receipts' });
    expect(within(dialog).getByText('Choose a category.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Add 1 line' })).toBeDisabled();
    expect(screen.queryByLabelText('From a receipt')).not.toBeInTheDocument();
  });

  it('holds back possible duplicates for review, unticked', async () => {
    const { calls } = await uploadReceipt([suggestion({ amount: 42.5, duplicate: 'Already on this report: Taxi, Dec 8, 42.50' })]);
    const dialog = await screen.findByRole('dialog', { name: 'Fill lines from receipts' });
    expect(within(dialog).getByText('Possible duplicate')).toBeInTheDocument();
    expect(within(dialog).getByText('Already on this report: Taxi, Dec 8, 42.50')).toBeInTheDocument();
    expect(within(dialog).getByRole('checkbox', { name: 'Add line from taxi.jpg' })).not.toBeChecked();
    expect(calls.find((c) => c.path.endsWith('/read'))?.body).toMatchObject({
      lines: [{ date: '2026-12-08', categoryId: 1, paidBy: 'self', amount: 42.5, description: 'Airport' }],
    });
  });

  it('does not read receipts when the reader is off', async () => {
    const { calls } = await uploadReceipt([suggestion()], false);
    await screen.findByText('taxi.jpg');
    expect(calls.some((c) => c.path.endsWith('/read'))).toBe(false);
  });
});
