import type { AttentionItem } from '@timetrax/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { homeProject, homeView } from '@/test/fixtures';
import { ME, mockApi, renderWithProviders } from '@/test/render';
import { AttentionPage } from './AttentionPage';
import { HomePage, orderHomeProjects } from './HomePage';

const attention = (n: number): AttentionItem[] =>
  Array.from({ length: n }, (_, i) => ({ kind: 'overdue', text: `Week ${40 + i} · Acme Water: overdue`, link: `/time/2026-10-0${i + 1}` }));

const projectTitles = () => screen.getAllByText(/^Project \d+$/).map((e) => e.textContent);

describe('Home', () => {
  it('shows at most 3 attention items and links to the rest', async () => {
    mockApi({ 'GET /home': homeView({ attention: attention(5) }) });
    renderWithProviders(<HomePage />);
    expect(await screen.findByText('Week 40 · Acme Water: overdue')).toBeInTheDocument();
    expect(screen.getByText('Week 42 · Acme Water: overdue')).toBeInTheDocument();
    expect(screen.queryByText('Week 43 · Acme Water: overdue')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View all (5)' })).toHaveAttribute('href', '/attention');
  });

  it('has no View all link when everything fits', async () => {
    mockApi({ 'GET /home': homeView({ attention: attention(3) }) });
    renderWithProviders(<HomePage />);
    await screen.findByText('Week 42 · Acme Water: overdue');
    expect(screen.queryByRole('link', { name: /View all/ })).not.toBeInTheDocument();
  });

  it('says so when nothing needs attention', async () => {
    mockApi({ 'GET /home': homeView() });
    renderWithProviders(<HomePage />);
    expect(await screen.findByText('Nothing pending.')).toBeInTheDocument();
    expect(screen.getByText('No projects assigned.')).toBeInTheDocument();
  });

  it('lists active projects first and shows 6 until Show all', async () => {
    const projects = [
      ...Array.from({ length: 6 }, (_, i) => homeProject(i + 1)),
      homeProject(7, { hours: 6, timeStatus: 'draft' }),
      homeProject(8, { timeStatus: 'submitted' }),
      homeProject(9, { expenseReportId: 3, expenseStatus: 'draft' }),
      homeProject(10, { timeStatus: 'draft' }), // empty draft: not active
    ];
    mockApi({ 'GET /home': homeView({ projects }) });
    renderWithProviders(<HomePage />);
    await screen.findByText('Project 7');
    expect(projectTitles()).toEqual(['Project 7', 'Project 8', 'Project 9', 'Project 1', 'Project 2', 'Project 3']);

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Show all (10)' }));
    expect(projectTitles()).toHaveLength(10);
    expect(projectTitles().at(-1)).toBe('Project 10');
    await user.click(screen.getByRole('button', { name: 'Show fewer' }));
    expect(projectTitles()).toHaveLength(6);
  });

  it('links each project row to its week and status report', async () => {
    mockApi({ 'GET /home': homeView({ projects: [homeProject(4, { hours: 2, timeStatus: 'draft', statusReport: 'due' })] }) });
    renderWithProviders(<HomePage />);
    const card = (await screen.findByText('Project 4')).closest('.mantine-Card-root') as HTMLElement;
    expect(within(card).getByRole('link', { name: /Time/ })).toHaveAttribute('href', '/time/2026-12-07?project=4');
    expect(within(card).getByRole('link', { name: /Status report/ })).toHaveAttribute('href', '/status/4/2026-12-07');
  });
});

describe('Home: pinned projects', () => {
  it('orders active projects, then pinned ones, then the rest', () => {
    const ids = (list: ReturnType<typeof homeProject>[]) => list.map((p) => p.projectId);
    const projects = [homeProject(1), homeProject(2), homeProject(3, { hours: 1 }), homeProject(4), homeProject(5, { hours: 2 })];
    expect(ids(orderHomeProjects(projects, [4, 5]))).toEqual([5, 3, 4, 1, 2]);
    expect(ids(orderHomeProjects(projects, []))).toEqual([3, 5, 1, 2, 4]);
  });

  it('shows pins from Choose projects and pins from Home', async () => {
    const projects = Array.from({ length: 8 }, (_, i) => homeProject(i + 1));
    const calls = mockApi({
      'GET /me': { ...ME, favouriteProjects: [8] },
      'GET /home': homeView({ projects }),
      'PUT /me/favourite-projects/2': [8, 2],
    });
    renderWithProviders(<HomePage />);
    await screen.findByText('Project 8');
    expect(projectTitles()[0]).toBe('Project 8'); // pinned, so within the first 6
    expect(screen.getByRole('button', { name: 'Unpin Project 8' })).toHaveAttribute('aria-pressed', 'true');

    await userEvent.setup().click(screen.getByRole('button', { name: 'Pin Project 2' }));
    expect(calls.some((c) => c.method === 'PUT' && c.path === '/me/favourite-projects/2')).toBe(true);
    expect(await screen.findByRole('button', { name: 'Unpin Project 2' })).toBeInTheDocument();
    expect(projectTitles().slice(0, 2)).toEqual(['Project 2', 'Project 8']);
  });
});

describe('Needs attention page', () => {
  it('lists every item', async () => {
    mockApi({ 'GET /home': homeView({ attention: attention(5) }) });
    renderWithProviders(<AttentionPage />);
    expect(await screen.findByText('Week 44 · Acme Water: overdue')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /overdue/ })).toHaveLength(5);
  });
});
