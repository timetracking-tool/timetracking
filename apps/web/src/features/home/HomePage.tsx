import { Anchor, Button, Card, Grid, Group, Progress, SimpleGrid, Stack, Text, Title, UnstyledButton } from '@mantine/core';
import { IconChevronRight, IconListCheck, IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { HomeProject, homeView, HomeView, todayIso } from '@timetrax/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PinButton } from '@/components/PinButton';
import { ErrorState, LoadingState } from '@/components/States';
import { StatusBadge } from '@/components/StatusBadge';
import { WeekLabel } from '@/components/WeekLabel';
import { api } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { fmtHours, fmtDate, fmtWeek, fmtWeekday } from '@/lib/format';
import { usePinProject } from '@/lib/pins';
import { useMe } from '@/lib/session';
import { AttentionList } from './AttentionList';

/** Items shown beside the week card; the rest are on /attention. */
const ATTENTION_ON_HOME = 3;
/** Project cards shown before "Show all". */
const PROJECTS_ON_HOME = 6;

/** Has hours, a sent timesheet or an expense report this week. */
function isActive(p: HomeProject) {
  return p.hours > 0 || (p.timeStatus !== 'notStarted' && p.timeStatus !== 'draft') || p.expenseReportId !== null;
}

/** Active projects first, then pinned ones (shared with Choose projects), then the rest; pins lead within each group. */
export function orderHomeProjects(projects: HomeProject[], pinned: number[]): HomeProject[] {
  const rank = (p: HomeProject) => (isActive(p) ? 0 : pinned.includes(p.projectId) ? 1 : 2);
  const pin = (p: HomeProject) => (pinned.includes(p.projectId) ? 0 : 1);
  return [...projects].sort((a, b) => rank(a) - rank(b) || pin(a) - pin(b));
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

/** B1: three blocks only: this week, by project, needs attention (frontend-design §6.7). */
export function HomePage() {
  const me = useMe();
  const query = useHomeView();
  const [allProjects, setAllProjects] = useState(false);
  const pinMutation = usePinProject();
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  const home = query.data;
  const today = todayIso();
  const toGo = Math.max(0, home.expectedHours - home.totalHours);
  const emptyWeekdays = home.days.filter((d, i) => i < 5 && d.date < today && d.hours === 0);
  const projects = orderHomeProjects(home.projects, me.favouriteProjects);
  const shownProjects = allProjects ? projects : projects.slice(0, PROJECTS_ON_HOME);

  const week = (
    <Card>
      <Group justify="space-between" mb="xs">
        <Text fw={700} fz={28} className="num">
          {fmtHours(home.totalHours)} <Text span c="dimmed" fz="md" fw={500}>of {home.expectedHours} h</Text>
        </Text>
        <Text size="sm" c="dimmed">
          due {fmtDate(home.dueDate)}
        </Text>
      </Group>
      <Progress value={Math.min(100, (home.totalHours / home.expectedHours) * 100)} size="lg" aria-label="Hours this week" styles={{ section: { backgroundImage: 'var(--tt-gradient)', backgroundSize: '100% 100%' } }} />
      <Text size="sm" mt="xs" c="dimmed">
        {toGo > 0 ? `${fmtHours(toGo)} h to go` : 'Expected hours reached'}
        {emptyWeekdays.length > 0 && ` · ${emptyWeekdays.map((d) => fmtWeekday(d.date)).join(', ')} ${emptyWeekdays.length === 1 ? 'is' : 'are'} empty`}
      </Text>
      <SimpleGrid cols={7} spacing={4} mt="md">
        {home.days.map((d) => (
          <Stack key={d.date} gap={0} align="center">
            <Text size="xs" c={d.date === today ? 'anchor' : 'dimmed'} fw={d.date === today ? 700 : 500}>
              {fmtWeekday(d.date).slice(0, 2)}
            </Text>
            <Text size="sm" fw={600} className="num">
              {d.hours ? fmtHours(d.hours) : '–'}
            </Text>
          </Stack>
        ))}
      </SimpleGrid>
      <SimpleGrid mt="md" cols={{ base: 1, xs: 2 }} spacing="sm">
        <Button component={Link} to={`/time/${home.weekStart}?day=${today}`} variant="gradient" leftSection={<IconPlus size={18} />}>
          Log time for today
        </Button>
        <Button component={Link} to={`/time/${home.weekStart}/projects`} variant="default" leftSection={<IconListCheck size={18} />}>
          Multiple projects
        </Button>
      </SimpleGrid>
    </Card>
  );

  const attention = (
    <Card h="100%">
      <Text size="xs" fw={700} c="dimmed" tt="uppercase" mb="sm">
        Needs attention
      </Text>
      <AttentionList items={home.attention.slice(0, ATTENTION_ON_HOME)} />
      {home.attention.length > ATTENTION_ON_HOME && (
        <Anchor component={Link} to="/attention" size="sm" fw={500} mt="xs" display="inline-block">
          View all ({home.attention.length})
        </Anchor>
      )}
    </Card>
  );

  return (
    <Stack gap="lg">
      <div>
        <Title order={1} fz={{ base: 26, sm: 32 }}>
          {greeting()}, {me.name.split(' ')[0]}
        </Title>
        <WeekLabel weekStart={home.weekStart} size="md" />
      </div>
      <Grid gutter="md">
        <Grid.Col span={{ base: 12, md: 8 }}>{week}</Grid.Col>
        <Grid.Col span={{ base: 12, md: 4 }}>{attention}</Grid.Col>
      </Grid>
      <div>
        <Text size="xs" fw={700} c="dimmed" tt="uppercase" mb="sm">
          This week by project
        </Text>
        {!home.projects.length ? (
          <Card>
            <Text size="sm" c="dimmed">
              No projects assigned.
            </Text>
          </Card>
        ) : (
          <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
            {shownProjects.map((p) => (
              <Card key={p.projectId} padding="md">
                <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs" mb="xs">
                  <Text fw={600}>{p.projectName}</Text>
                  <PinButton
                    name={p.projectName}
                    pinned={me.favouriteProjects.includes(p.projectId)}
                    onToggle={() => pinMutation.mutate({ projectId: p.projectId, pin: !me.favouriteProjects.includes(p.projectId) })}
                  />
                </Group>
                <Row label="Time" to={`/time/${home.weekStart}?project=${p.projectId}`}>
                  <StatusBadge status={p.timeStatus} size="sm" />
                  <Text size="sm" className="num">
                    {fmtHours(p.hours)} h
                  </Text>
                </Row>
                {p.expenseStatus && (
                  <Row label="Expenses" to={p.expenseReportId ? `/expenses/${p.expenseReportId}` : `/expenses/new?project=${p.projectId}&week=${home.weekStart}`}>
                    <StatusBadge status={p.expenseStatus} size="sm" />
                  </Row>
                )}
                {p.statusReport && (
                  <Row label="Status report" to={`/status/${p.projectId}/${home.weekStart}`}>
                    <Text size="sm" c={p.statusReport === 'done' ? 'var(--tt-success)' : 'var(--tt-warning)'} fw={500}>
                      {p.statusReport === 'done' ? 'Done' : `Due ${fmtDate(home.weekEnd)}`}
                    </Text>
                  </Row>
                )}
              </Card>
            ))}
          </SimpleGrid>
        )}
        {projects.length > PROJECTS_ON_HOME && (
          <Anchor component="button" type="button" size="sm" fw={500} mt="sm" onClick={() => setAllProjects((v) => !v)}>
            {allProjects ? 'Show fewer' : `Show all (${projects.length})`}
          </Anchor>
        )}
      </div>
    </Stack>
  );
}

/** GET /home, shared by Home and the Needs attention page. */
export function useHomeView() {
  return useQuery({ queryKey: keys.home, queryFn: () => api<HomeView>('/home', { schema: homeView }) });
}

function Row({ label, to, children }: { label: string; to: string; children: React.ReactNode }) {
  return (
    <UnstyledButton component={Link} to={to} py={6} style={{ borderTop: '1px solid var(--tt-border)', display: 'block' }}>
      <Group justify="space-between" wrap="nowrap">
        <Text size="sm" c="dimmed">
          {label}
        </Text>
        <Group gap="xs" wrap="nowrap">
          {children}
          <IconChevronRight size={16} color="var(--tt-muted)" />
        </Group>
      </Group>
    </UnstyledButton>
  );
}
