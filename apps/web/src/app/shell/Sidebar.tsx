import {
  AppShell,
  Badge,
  Divider,
  Group,
  Indicator,
  NavLink,
  ScrollArea,
  Stack,
  Text,
  ThemeIcon,
  Tooltip,
} from '@mantine/core';
import {
  IconClock,
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
} from '@tabler/icons-react';
import { Link, useLocation } from 'react-router-dom';
import { useSession } from '@/lib/session';
import { activePath, NAV, NavItem } from './nav';

export function Logo() {
  return (
    <Group gap={10} wrap="nowrap">
      <ThemeIcon size={32} radius="md" color="trax">
        <IconClock size={20} stroke={2.2} />
      </ThemeIcon>
      <Text fw={700} fz={18} style={{ letterSpacing: '-0.01em' }}>
        Timetrax
      </Text>
    </Group>
  );
}

/** Desktop navigation; `collapsed` shows an icon rail with tooltips. The fold toggle sits at the bottom. */
export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { me } = useSession();
  const { pathname } = useLocation();
  const sections = NAV.filter((s) => !s.requires || me?.capabilities.includes(s.requires));
  const active = activePath(
    pathname,
    sections.flatMap((s) => s.items),
  );
  const pending = me?.pendingApprovals ?? 0;

  return (
    <>
      <AppShell.Section grow component={ScrollArea} type="never">
        <Stack gap={collapsed ? 'xs' : 'lg'} p={collapsed ? 'xs' : 'md'}>
          {sections.map((section, i) => (
            <Stack key={section.title} gap={2} component="nav" aria-label={section.title}>
              {collapsed ? (
                i > 0 && <Divider my={4} />
              ) : (
                <Text
                  px={10}
                  pb={4}
                  fz={11}
                  fw={700}
                  c="dimmed"
                  tt="uppercase"
                  style={{ letterSpacing: '0.08em' }}
                >
                  {section.title}
                </Text>
              )}
              {section.items
                .filter((item) => !collapsed || (!item.child && item.icon))
                .map((item) => (
                  <SidebarLink
                    key={item.to}
                    item={item}
                    collapsed={collapsed}
                    active={active === item.to}
                    badge={item.badge === 'approvals' ? pending : 0}
                  />
                ))}
            </Stack>
          ))}
        </Stack>
      </AppShell.Section>
      <AppShell.Section
        p={collapsed ? 'xs' : 'md'}
        style={{ borderTop: '1px solid var(--app-shell-border-color)' }}
      >
        <CollapseToggle collapsed={collapsed} onToggle={onToggle} />
      </AppShell.Section>
    </>
  );
}

function CollapseToggle({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const label = collapsed ? 'Expand menu' : 'Collapse menu';
  const Icon = collapsed ? IconLayoutSidebarLeftExpand : IconLayoutSidebarLeftCollapse;
  const button = (
    <NavLink
      component="button"
      onClick={onToggle}
      aria-label={label}
      aria-expanded={!collapsed}
      label={collapsed ? undefined : label}
      leftSection={<Icon size={collapsed ? 20 : 18} />}
      c="dimmed"
      h={collapsed ? 40 : 36}
      style={{ borderRadius: 8, justifyContent: collapsed ? 'center' : undefined }}
      styles={
        collapsed ? { section: { marginInlineEnd: 0 }, body: { display: 'none' } } : undefined
      }
    />
  );
  return collapsed ? (
    <Tooltip label={label} position="right" withArrow>
      {button}
    </Tooltip>
  ) : (
    button
  );
}

function SidebarLink({
  item,
  collapsed,
  active,
  badge,
}: {
  item: NavItem;
  collapsed: boolean;
  active: boolean;
  badge: number;
}) {
  const icon = item.icon ? <item.icon size={collapsed ? 20 : 18} /> : undefined;
  if (collapsed) {
    return (
      <Tooltip label={item.label} position="right" withArrow>
        <NavLink
          component={Link}
          to={item.to}
          aria-label={item.label}
          active={active}
          leftSection={
            <Indicator color="red" size={8} offset={2} disabled={!badge}>
              {icon}
            </Indicator>
          }
          h={40}
          style={{ borderRadius: 8, justifyContent: 'center' }}
          styles={{ section: { marginInlineEnd: 0 }, body: { display: 'none' } }}
          aria-current={active ? 'page' : undefined}
        />
      </Tooltip>
    );
  }
  return (
    <NavLink
      component={Link}
      to={item.to}
      label={item.label}
      active={active}
      leftSection={icon}
      rightSection={
        badge > 0 ? (
          <Badge size="sm" color="red" variant="filled" circle={badge < 10}>
            {badge}
          </Badge>
        ) : undefined
      }
      pl={item.child ? 38 : undefined}
      h={item.child ? 32 : 36}
      style={{ borderRadius: 8 }}
      fw={active ? 600 : 500}
      aria-current={active ? 'page' : undefined}
    />
  );
}
