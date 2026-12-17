import { AppShell, Avatar, Badge, Group, Menu, Text, UnstyledButton } from '@mantine/core';
import { useLocalStorage } from '@mantine/hooks';
import { IconChevronDown, IconLogout, IconUser } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { InstallBanner } from '@/components/InstallBanner';
import { useIsPhone } from '@/lib/responsive';
import { useSession } from '@/lib/session';
import { BottomTabs } from './BottomTabs';
import { Logo, Sidebar } from './Sidebar';

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

/** Time entry screens (week grid, choose projects, enter hours) need the width: the menu folds there. */
const WIDE_SCREENS = /^\/time\/\d{4}-\d{2}-\d{2}(\/(projects|entry))?$/;

/** The person's own choice; time entry screens fold the menu until they leave or expand it. */
function useNavCollapsed(pathname: string) {
  const [preference, setPreference] = useLocalStorage({
    key: 'timetrax.navCollapsed',
    defaultValue: false,
  });
  const auto = WIDE_SCREENS.test(pathname);
  const [override, setOverride] = useState<boolean | null>(null);
  useEffect(() => setOverride(null), [auto]);
  const collapsed = override ?? (auto || preference);
  const toggle = () => (auto ? setOverride(!collapsed) : setPreference(!collapsed));
  return { collapsed, toggle };
}

export function AppLayout() {
  const phone = useIsPhone();
  const { me, signOut } = useSession();
  const { pathname } = useLocation();
  const { collapsed, toggle } = useNavCollapsed(pathname);

  return (
    <AppShell
      navbar={{ width: collapsed ? 68 : 240, breakpoint: 'sm', collapsed: { mobile: true } }}
      header={{ height: phone ? 52 : 56 }}
      footer={phone ? { height: 64 } : undefined}
      padding={phone ? 'md' : 'xl'}
    >
      <AppShell.Header px="md">
        <Group h="100%" justify="space-between" wrap="nowrap">
          <UnstyledButton component={Link} to="/" aria-label="Timetrax home">
            <Logo />
          </UnstyledButton>
          <Group gap="md" wrap="nowrap">
            {import.meta.env.DEV && !phone && (
              <Badge color="orange" variant="light" title="Synthetic data from the in-memory API">
                DEV · sample data
              </Badge>
            )}
            <Menu position="bottom-end" width={200}>
              <Menu.Target>
                <UnstyledButton aria-label="Account menu">
                  <Group gap={8} wrap="nowrap">
                    <Avatar size={32} variant="gradient" radius="xl">
                      {me ? initials(me.name) : ''}
                    </Avatar>
                    {!phone && (
                      <>
                        <Text size="sm" fw={500}>
                          {me?.name}
                        </Text>
                        <IconChevronDown size={14} />
                      </>
                    )}
                  </Group>
                </UnstyledButton>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item component={Link} to="/profile" leftSection={<IconUser size={16} />}>
                  Profile
                </Menu.Item>
                <Menu.Divider />
                <Menu.Item leftSection={<IconLogout size={16} />} onClick={() => void signOut()}>
                  Sign out
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar>
        <Sidebar collapsed={collapsed} onToggle={toggle} />
      </AppShell.Navbar>
      <AppShell.Main>
        <div style={{ maxWidth: collapsed ? 1600 : 1400, margin: '0 auto' }}>
          {phone && <InstallBanner />}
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
