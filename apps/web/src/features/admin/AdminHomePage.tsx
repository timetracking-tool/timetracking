import { Button, Card, Group, Stack, Text, ThemeIcon } from '@mantine/core';
import { IconCircleCheck } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { AdminTodo, adminHome } from '@timetrax/shared';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/PageHeader';
import { ErrorState, LoadingState } from '@/components/States';
import { api } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';

/** I1: admin home as a to-do list: sentence, number, one action (frontend-design §6.7). */
export function AdminHomePage() {
  const query = useQuery({ queryKey: keys.admin.home, queryFn: () => api('/admin/home', { schema: adminHome }) });
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  const todos = query.data.todos.filter((t) => t.count > 0);

  return (
    <>
      <PageHeader title="Admin" subtitle="What needs attention across Timetrax." />
      <Stack maw={760}>
        <TodoGroup title="Fix now" items={todos.filter((t) => t.group === 'fixNow')} empty="Nothing needs fixing." />
        <TodoGroup title="Coming up" items={todos.filter((t) => t.group === 'comingUp')} empty="Nothing coming up in the next two weeks." />
      </Stack>
    </>
  );
}

function TodoGroup({ title, items, empty }: { title: string; items: AdminTodo[]; empty: string }) {
  return (
    <Stack gap="xs">
      <Text fw={600} size="sm" c="dimmed">
        {title}
      </Text>
      {items.length === 0 ? (
        <Card>
          <Group>
            <ThemeIcon color="green" variant="light" radius="xl">
              <IconCircleCheck size={18} />
            </ThemeIcon>
            <Text size="sm">{empty}</Text>
          </Group>
        </Card>
      ) : (
        items.map((t) => (
          <Card key={t.text}>
            <Group justify="space-between" wrap="nowrap">
              <Text>{t.text}</Text>
              <Button component={Link} to={t.link} variant="light" size="xs">
                {t.action}
              </Button>
            </Group>
          </Card>
        ))
      )}
    </Stack>
  );
}
