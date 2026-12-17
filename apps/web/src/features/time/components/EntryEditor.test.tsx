import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DESCRIPTION_MAX } from '@timetrax/shared';
import { describe, expect, it, vi } from 'vitest';
import { cell, projectWeek, weekView } from '@/test/fixtures';
import { renderWithProviders, mockApi } from '@/test/render';
import { EntryEditor, EntryTarget } from './EntryEditor';

const TUE = '2026-12-08';

function setup(target: EntryTarget, cells = [cell(1, TUE, 2, 0, 'Wiring')]) {
  mockApi({});
  const onApply = vi.fn();
  const onClose = vi.fn();
  renderWithProviders(<EntryEditor view={weekView([projectWeek(7, cells)])} target={target} onApply={onApply} onClose={onClose} />);
  return { onApply, onClose, user: userEvent.setup() };
}

describe('EntryEditor (hours popup)', () => {
  it('keeps typed descriptions (regression: typing crashed the popup)', async () => {
    const { user } = setup({ projectId: 7, taskId: 1, date: TUE });
    const description = await screen.findByPlaceholderText('Description');
    await user.clear(description);
    await user.type(description, 'Design review');
    expect(description).toHaveValue('Design review');
    expect(screen.getByText(`13 / ${DESCRIPTION_MAX}`)).toBeInTheDocument();
  });

  it('applies hours, description and copied days', async () => {
    const { user, onApply, onClose } = setup({ projectId: 7, taskId: 1, date: TUE });
    const hours = await screen.findByLabelText('Billable hours');
    await user.clear(hours);
    await user.type(hours, '4.5');
    await user.clear(screen.getByPlaceholderText('Description'));
    await user.type(screen.getByPlaceholderText('Description'), 'Testing');
    await user.click(screen.getByLabelText(/^Thu/));
    await user.click(screen.getByRole('button', { name: 'Done' }));

    const value = { billable: 4.5, nonBillable: 0, billableDescription: 'Testing', nonBillableDescription: '' };
    expect(onApply).toHaveBeenCalledWith(7, 1, [
      { date: TUE, value: expect.objectContaining(value) },
      { date: '2026-12-10', value: expect.objectContaining(value) },
    ]);
    expect(onClose).toHaveBeenCalled();
  });

  it('records non-billable hours with their own description', async () => {
    const { user, onApply } = setup({ projectId: 7, taskId: 1, date: TUE });
    await user.click(await screen.findByRole('button', { name: '+ Add non-billable hours' }));
    await user.type(screen.getByLabelText('Non-billable hours'), '1');
    await user.type(screen.getByLabelText('Non-billable description'), 'Internal sync');
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(onApply.mock.calls[0]![2][0].value).toMatchObject({ billable: 2, nonBillable: 1, nonBillableDescription: 'Internal sync' });
  });

  it('blocks a day over 24 hours', async () => {
    const { user } = setup({ projectId: 7, taskId: 1, date: TUE }, [cell(1, TUE, 2), cell(2, TUE, 0, 20)]);
    const hours = await screen.findByLabelText('Billable hours');
    await user.clear(hours);
    await user.type(hours, '6');
    expect(screen.getByText(/exceeds the 24 h limit/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Done' })).toBeDisabled();
  });

  it('asks for project and task in Add time mode', async () => {
    const { user, onApply } = setup({ date: TUE }, []);
    expect(await screen.findByRole('button', { name: 'Add' })).toBeDisabled();
    await user.click(screen.getByRole('textbox', { name: 'Task' }));
    await user.click(await screen.findByRole('option', { name: 'Build' }));
    await user.type(screen.getByLabelText('Billable hours'), '3');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(onApply).toHaveBeenCalledWith(7, 1, [{ date: TUE, value: expect.objectContaining({ billable: 3 }) }]);
  });
});
