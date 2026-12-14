import { Badge, Button, Card, NavLink, Stack, Text } from '@mantine/core';
import { IconLogout, IconUser } from '@tabler/icons-react';
import { Link } from 'react-router-dom';
import { NAV } from '@/app/shell/nav';
import { PageHeader } from '@/components/PageHeader';
import { useMe, useSession } from '@/lib/session';

/** Phone "More" tab: everything not on the bottom bar. */
export function MorePage() {
  const me = useMe();
  const { signOut } = useSession();
  return (
    <>
      <PageHeader title="More" />
      <Stack>
        {NAV.filter((s) => !s.requires || me.capabilities.includes(s.requires)).map((section) => (
          <Card key={section.title} padding={0}>
            <Text size="xs" fw={600} c="dimmed" tt="uppercase" px="md" pt="sm" pb={4}>
              {section.title}
            </Text>
            {section.items
              .filter((i) => !i.child)
              .map((i) => (
                <NavLink
                  key={i.to}
                  component={Link}
                  to={i.to}
                  label={i.label}
                  leftSection={i.icon ? <i.icon size={20} /> : undefined}
                  rightSection={
                    i.badge === 'approvals' && me.pendingApprovals > 0 ? (
                      <Badge size="sm" circle>
                        {me.pendingApprovals}
                      </Badge>
                    ) : undefined
                  }
                  py="sm"
                />
              ))}
          </Card>
        ))}
        <Card padding={0}>
          <NavLink component={Link} to="/profile" label="Profile and preferences" leftSection={<IconUser size={20} />} py="sm" />
        </Card>
        <Button variant="default" leftSection={<IconLogout size={18} />} onClick={signOut}>
          Sign out
        </Button>
      </Stack>
    </>
  );
}
