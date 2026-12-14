import { Button, Card, Grid, Group, Progress, SimpleGrid, Stack, Text, ThemeIcon, Title, UnstyledButton } from '@mantine/core';
import {
  IconArrowBackUp,
  IconChevronRight,
  IconCircleCheck,
  IconClockExclamation,
  IconFileText,
  IconListCheck,
  IconPlus,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { AttentionItem, homeView, HomeView, todayIso } from '@timetrax/shared';
import { Link } from 'react-router-dom';
import { ErrorState, LoadingState } from '@/components/States';
import { StatusBadge } from '@/components/StatusBadge';
import { api } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { fmtHours, fmtShort, fmtWeek, fmtWeekday } from '@/lib/format';
import { useMe } from '@/lib/session';

const ICONS: Record<AttentionItem['kind'], { Icon: typeof IconArrowBackUp; color: string }> = {
  rejected: { Icon: IconArrowBackUp, color: 'red' },
  overdue: { Icon: IconClockExclamation, color: 'orange' },
  approvals: { Icon: IconCircleCheck, color: 'trax' },
  statusReport: { Icon: IconFileText, color: 'gray' },
};

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

/** B1: three blocks only: this week, by project, needs attention (frontend-design §6.7). */
export function HomePage() {
  const me = useMe();
  const query = useQuery({ queryKey: keys.home, queryFn: () => api<HomeView>('/home', { schema: homeView }) });
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  const home = query.data;
  const today = todayIso();
  const toGo = Math.max(0, home.expectedHours - home.totalHours);
  const emptyWeekdays = home.days.filter((d, i) => i < 5 && d.date < today && d.hours === 0);

  const week = (
    <Card>
      <Group justify="space-between" mb="xs">
        <Text fw={700} fz={28} className="num">
          {fmtHours(home.totalHours)} <Text span c="dimmed" fz="md" fw={500}>of {home.expectedHours} h</Text>
        </Text>
        <Text size="sm" c="dimmed">
          due {fmtShort(home.dueDate)}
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
          Fill several projects
        </Button>
      </SimpleGrid>
    </Card>
  );

  const attention = (
    <Card h="100%">
      <Text size="xs" fw={700} c="dimmed" tt="uppercase" mb="sm">
        Needs your attention
      </Text>
      {!home.attention.length ? (
        <Text size="sm" c="dimmed">
          All clear.
        </Text>
      ) : (
        <Stack gap={4}>
          {home.attention.map((a, i) => {
            const { Icon, color } = ICONS[a.kind];
            return (
              <UnstyledButton key={i} component={Link} to={a.link} py={8} style={{ borderRadius: 8 }}>
                <Group wrap="nowrap" gap="sm">
                  <ThemeIcon variant="light" color={color} radius="xl">
                    <Icon size={16} />
                  </ThemeIcon>
                  <Text size="sm" style={{ flex: 1 }}>
                    {a.text}
                  </Text>
                  <IconChevronRight size={16} color="var(--tt-muted)" />
                </Group>
              </UnstyledButton>
            );
          })}
        </Stack>
      )}
    </Card>
  );

  return (
    <Stack gap="lg">
      <div>
        <Title order={1} fz={{ base: 26, sm: 32 }}>
          {greeting()}, {me.name.split(' ')[0]}
        </Title>
        <Text c="dimmed">{fmtWeek(home.weekStart)}</Text>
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
              You're not assigned to any projects yet. Your admin adds you to projects.
            </Text>
          </Card>
        ) : (
          <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
            {home.projects.map((p) => (
              <Card key={p.projectId} padding="md">
                <Text fw={600} mb="xs">
                  {p.customerName} · {p.projectName}
                </Text>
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
                      {p.statusReport === 'done' ? 'Done' : `Due ${fmtShort(home.weekEnd)}`}
                    </Text>
                  </Row>
                )}
              </Card>
            ))}
          </SimpleGrid>
        )}
      </div>
    </Stack>
  );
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
