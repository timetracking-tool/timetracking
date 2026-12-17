import type { ExpenseReport } from '@timetrax/shared';
import { screen } from '@testing-library/react';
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

function setup(r: ExpenseReport) {
  const calls = mockApi({
    [`GET /expense-reports/${r.id}`]: r,
    [`DELETE /expense-reports/${r.id}`]: () => ({ status: 204 }),
    'GET /reference/expense-categories': [{ id: 1, name: 'Taxi', group: null, defaultPaidBy: 'self' }],
    'GET /reference/currencies': [{ code: 'USD', description: 'US dollar', base: true }],
  });
  renderWithProviders(<ExpenseEditorPage />, { route: `/expenses/${r.id}`, path: '/expenses/:id' });
  return { calls, user: userEvent.setup() };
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
