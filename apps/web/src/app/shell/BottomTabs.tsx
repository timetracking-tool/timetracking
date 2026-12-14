import { Indicator, SimpleGrid, Text, UnstyledButton } from '@mantine/core';
import { IconCircleCheck, IconClock, IconDots, IconFileText, IconHome, IconReceipt } from '@tabler/icons-react';
import { Link, useLocation } from 'react-router-dom';
import { useSession } from '@/lib/session';

/** Phone navigation: Home, Time, Expenses, Approvals (approvers) or Status, More. */
export function BottomTabs() {
  const { me } = useSession();
  const { pathname } = useLocation();
  const approver = me?.capabilities.includes('approver');
  const tabs = [
    { label: 'Home', to: '/', icon: IconHome, match: (p: string) => p === '/' },
    { label: 'Time', to: '/time', icon: IconClock, match: (p: string) => p.startsWith('/time') },
    { label: 'Expenses', to: '/expenses', icon: IconReceipt, match: (p: string) => p.startsWith('/expenses') },
    approver
      ? { label: 'Approve', to: '/approvals', icon: IconCircleCheck, match: (p: string) => p.startsWith('/approvals'), badge: me?.pendingApprovals }
      : { label: 'Status', to: '/status', icon: IconFileText, match: (p: string) => p.startsWith('/status') },
    {
      label: 'More',
      to: '/more',
      icon: IconDots,
      match: (p: string) => ['/more', '/profile', '/reports', '/admin'].some((x) => p.startsWith(x)) || (!!approver && p.startsWith('/status')),
    },
  ];
  return (
    <SimpleGrid cols={5} spacing={0} h="100%" component="nav" aria-label="Main">
      {tabs.map((t) => {
        const active = t.match(pathname);
        const color = active ? 'var(--mantine-color-trax-7)' : 'var(--tt-muted)';
        return (
          <UnstyledButton
            key={t.to}
            component={Link}
            to={t.to}
            aria-current={active ? 'page' : undefined}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, color }}
          >
            <Indicator disabled={!('badge' in t) || !t.badge} label={'badge' in t ? t.badge : undefined} size={16} color="red" offset={2}>
              <t.icon size={22} stroke={active ? 2.2 : 1.8} />
            </Indicator>
            <Text fz={11} fw={active ? 700 : 500} c="inherit">
              {t.label}
            </Text>
          </UnstyledButton>
        );
      })}
    </SimpleGrid>
  );
}
