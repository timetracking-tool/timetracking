import { Badge, Box, Group, NavLink, ScrollArea, Stack, Text, ThemeIcon } from '@mantine/core';
import { IconClock } from '@tabler/icons-react';
import { Link, useLocation } from 'react-router-dom';
import { useSession } from '@/lib/session';
import { activePath, NAV } from './nav';

export function Logo() {
  return (
    <Group gap={10}>
      <ThemeIcon size={32} radius="md" color="trax">
        <IconClock size={20} stroke={2.2} />
      </ThemeIcon>
      <Text fw={700} fz={18} style={{ letterSpacing: '-0.01em' }}>
        Timetrax
      </Text>
    </Group>
  );
}

export function Sidebar() {
  const { me } = useSession();
  const { pathname } = useLocation();
  const sections = NAV.filter((s) => !s.requires || me?.capabilities.includes(s.requires));
  const active = activePath(pathname, sections.flatMap((s) => s.items));

  return (
    <ScrollArea type="never" h="100%">
      <Stack gap="lg" p="md">
        <Box px={8} pt={4}>
          <Logo />
        </Box>
        {sections.map((section) => (
          <Stack key={section.title} gap={2} component="nav" aria-label={section.title}>
            <Text px={10} pb={4} fz={11} fw={700} c="dimmed" tt="uppercase" style={{ letterSpacing: '0.08em' }}>
              {section.title}
            </Text>
            {section.items.map((item) => (
              <NavLink
                key={item.to}
                component={Link}
                to={item.to}
                label={item.label}
                active={active === item.to}
                leftSection={item.icon ? <item.icon size={18} /> : undefined}
                rightSection={
                  item.badge === 'approvals' && me?.pendingApprovals ? (
                    <Badge size="sm" color="red" variant="filled" circle={me.pendingApprovals < 10}>
                      {me.pendingApprovals}
                    </Badge>
                  ) : undefined
                }
                pl={item.child ? 38 : undefined}
                h={item.child ? 32 : 36}
                style={{ borderRadius: 8 }}
                fw={active === item.to ? 600 : 500}
                aria-current={active === item.to ? 'page' : undefined}
              />
            ))}
          </Stack>
        ))}
      </Stack>
    </ScrollArea>
  );
}
