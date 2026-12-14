import { AppShell, Avatar, Badge, Group, Menu, UnstyledButton, Text } from '@mantine/core';
import { IconChevronDown, IconLogout, IconUser } from '@tabler/icons-react';
import { Link, Outlet } from 'react-router-dom';
import { useIsPhone } from '@/lib/responsive';
import { useSession } from '@/lib/session';
import { BottomTabs } from './BottomTabs';
import { Sidebar } from './Sidebar';

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

export function AppLayout() {
  const phone = useIsPhone();
  const { me, signOut } = useSession();

  return (
    <AppShell
      navbar={{ width: 240, breakpoint: 'sm', collapsed: { mobile: true } }}
      header={{ height: 56, collapsed: phone }}
      footer={phone ? { height: 64 } : undefined}
      padding={phone ? 'md' : 'xl'}
    >
      <AppShell.Header px="xl">
        <Group h="100%" justify="flex-end" gap="md">
          {import.meta.env.DEV && (
            <Badge color="orange" variant="light" title="Synthetic data from the in-memory API">
              DEV · sample data
            </Badge>
          )}
          <Menu position="bottom-end" width={200}>
            <Menu.Target>
              <UnstyledButton aria-label="Account menu">
                <Group gap={8}>
                  <Avatar size={32} color="trax" radius="xl">
                    {me ? initials(me.name) : ''}
                  </Avatar>
                  <Text size="sm" fw={500}>
                    {me?.name}
                  </Text>
                  <IconChevronDown size={14} />
                </Group>
              </UnstyledButton>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item component={Link} to="/profile" leftSection={<IconUser size={16} />}>
                Profile and settings
              </Menu.Item>
              <Menu.Divider />
              <Menu.Item leftSection={<IconLogout size={16} />} onClick={signOut}>
                Sign out
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar>
        <Sidebar />
      </AppShell.Navbar>
      <AppShell.Main>
        <div style={{ maxWidth: 1400, margin: '0 auto' }}>
          <Outlet />
        </div>
      </AppShell.Main>
      {phone && (
        <AppShell.Footer>
          <BottomTabs />
        </AppShell.Footer>
      )}
    </AppShell>
  );
}
