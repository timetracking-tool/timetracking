import { ActionIcon, Group, Stack, Text, Title } from '@mantine/core';
import { IconChevronLeft } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

interface Props {
  title: ReactNode;
  subtitle?: ReactNode;
  back?: string;
  badge?: ReactNode;
  actions?: ReactNode;
}

export function PageHeader({ title, subtitle, back, badge, actions }: Props) {
  return (
    <Group justify="space-between" align="flex-start" mb="lg" gap="sm">
      <Group gap="xs" align="flex-start" wrap="nowrap" style={{ minWidth: 0 }}>
        {back && (
          <ActionIcon component={Link} to={back} variant="subtle" color="gray" size="lg" aria-label="Back" mt={-2}>
            <IconChevronLeft size={20} />
          </ActionIcon>
        )}
        <Stack gap={2} style={{ minWidth: 0 }}>
          <Group gap="sm" wrap="wrap">
            <Title order={1}>{title}</Title>
            {badge}
          </Group>
          {subtitle && (
            <Text size="sm" c="dimmed">
              {subtitle}
            </Text>
          )}
        </Stack>
      </Group>
      {actions && <Group gap="xs">{actions}</Group>}
    </Group>
  );
}
