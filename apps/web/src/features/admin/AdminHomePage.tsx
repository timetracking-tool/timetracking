import { Button, Card, Group, SimpleGrid, Stack, Text, ThemeIcon } from '@mantine/core';
import { IconCircleCheck } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { AdminTodo, adminHome } from '@timetrax/shared';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/PageHeader';
import { ErrorState, LoadingState } from '@/components/States';
import { api } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';

/** I1: admin home as tiles: what's inside, its total and one action. Zero tiles show as clear. */
export function AdminHomePage() {
  const query = useQuery({ queryKey: keys.admin.home, queryFn: () => api('/admin/home', { schema: adminHome }) });
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  const { todos } = query.data;

  return (
    <>
      <PageHeader title="Admin" />
      <Stack gap="xl">
        <TileGroup title="Fix now" items={todos.filter((t) => t.group === 'fixNow')} urgent />
        <TileGroup title="Coming up" items={todos.filter((t) => t.group === 'comingUp')} />
      </Stack>
    </>
  );
}

function TileGroup({ title, items, urgent = false }: { title: string; items: AdminTodo[]; urgent?: boolean }) {
  return (
    <Stack gap="xs">
      <Text fw={700} size="xs" c="dimmed" tt="uppercase">
        {title}
      </Text>
      <SimpleGrid cols={{ base: 1, xs: 2, lg: 4 }} spacing="md">
        {items.map((t) => (
          <Tile key={t.title} item={t} urgent={urgent} />
        ))}
      </SimpleGrid>
    </Stack>
  );
}

function Tile({ item, urgent }: { item: AdminTodo; urgent: boolean }) {
  const clear = item.count === 0;
  return (
    <Card padding="lg" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <Text fw={600}>{item.title}</Text>
      <Text size="xs" c="dimmed">
        {item.detail}
      </Text>
      <Group justify="space-between" align="flex-end" mt="md" wrap="nowrap" style={{ marginTop: 'auto', paddingTop: 16 }}>
        {clear ? (
          <Group gap={6}>
            <ThemeIcon color="green" variant="light" radius="xl" size="md">
              <IconCircleCheck size={16} />
            </ThemeIcon>
            <Text size="sm" c="dimmed">
              All clear
            </Text>
          </Group>
        ) : (
          <Text fz={36} fw={700} lh={1} className="num" c={urgent ? 'var(--tt-danger)' : undefined}>
            {item.count}
          </Text>
        )}
        {!clear && (
          <Button component={Link} to={item.link} variant="light" size="xs">
            {item.action}
          </Button>
        )}
      </Group>
    </Card>
  );
}
