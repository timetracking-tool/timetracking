import {
  IconCategory,
  IconChartBar,
  IconCircleCheck,
  IconClock,
  IconFileText,
  IconHome,
  IconListDetails,
  IconReceipt,
  IconShieldHalf,
  IconBriefcase,
  IconUsers,
} from '@tabler/icons-react';
import type { Capability } from '@timetrax/shared';

export interface NavItem {
  label: string;
  to: string;
  icon?: typeof IconHome;
  /** Sub-item rendered indented under its parent. */
  child?: boolean;
  /** Highlight only on an exact path match. */
  exact?: boolean;
  badge?: 'approvals';
}

export interface NavSection {
  title: string;
  requires?: Capability;
  items: NavItem[];
}

export const NAV: NavSection[] = [
  {
    title: 'My work',
    items: [
      { label: 'Home', to: '/', icon: IconHome, exact: true },
      { label: 'Time', to: '/time', icon: IconClock },
      { label: 'History', to: '/time/history', child: true },
      { label: 'Expenses', to: '/expenses', icon: IconReceipt },
      { label: 'Status reports', to: '/status', icon: IconFileText },
    ],
  },
  {
    title: 'Approvals',
    requires: 'approver',
    items: [{ label: 'Inbox', to: '/approvals', icon: IconCircleCheck, badge: 'approvals' }],
  },
  { title: 'Reports', items: [{ label: 'My hours', to: '/reports/my-hours', icon: IconChartBar }] },
  {
    title: 'Admin',
    requires: 'admin',
    items: [
      { label: 'Admin home', to: '/admin', icon: IconShieldHalf, exact: true },
      { label: 'Projects', to: '/admin/projects', icon: IconBriefcase },
      { label: 'Users', to: '/admin/users', icon: IconUsers },
      { label: 'Expense categories', to: '/admin/expense-categories', icon: IconCategory },
      { label: 'Work items', to: '/admin/work-items', icon: IconListDetails },
    ],
  },
];

/** Longest matching nav path wins, so /time/history doesn't also light up Time. */
export function activePath(pathname: string, items: NavItem[]): string | undefined {
  return items
    .filter((i) => (i.exact ? pathname === i.to : pathname === i.to || pathname.startsWith(i.to === '/' ? '/__' : `${i.to}/`)))
    .sort((a, b) => b.to.length - a.to.length)[0]?.to;
}
