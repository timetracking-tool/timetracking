import { Card, Group, SegmentedControl, Stack, Text, useMantineColorScheme } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Me, Preferences, preferences as preferencesSchema } from '@timetrax/shared';
import { PageHeader } from '@/components/PageHeader';
import { api } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { useMe } from '@/lib/session';

const CAPABILITY_LABEL: Record<string, string> = { resource: 'Employee', approver: 'Approver', srLead: 'Status report lead', admin: 'Admin' };

/** H1: who I am (read-only, from the directory) and my preferences. */
export function ProfilePage() {
  const me = useMe();
  const qc = useQueryClient();
  const { setColorScheme } = useMantineColorScheme();

  const save = useMutation({
    mutationFn: (prefs: Preferences) => api('/me/preferences', { method: 'PUT', body: prefs, schema: preferencesSchema }),
    onMutate: (prefs) => {
      qc.setQueryData<Me>(keys.me, (m) => (m ? { ...m, preferences: prefs } : m));
      setColorScheme(prefs.theme);
    },
    onError: () => {
      void qc.invalidateQueries({ queryKey: keys.me });
      notifications.show({ color: 'red', message: "Your preference wasn't saved. Try again." });
    },
  });
  const set = <K extends keyof Preferences>(k: K, v: Preferences[K]) => save.mutate({ ...me.preferences, [k]: v });

  return (
    <>
      <PageHeader title="Profile" />
      <Stack maw={640}>
        <Card>
          <Stack gap="xs">
            <Row label="Name" value={me.name} />
            <Row label="Email" value={me.email ?? '—'} />
            <Row label="Type" value={me.type} />
            <Row label="Manager" value={me.manager ?? '—'} />
            <Row label="Roles" value={me.capabilities.map((c) => CAPABILITY_LABEL[c] ?? c).join(', ')} />
            <Text size="xs" c="dimmed">
              Note: Managed by your administrator.
            </Text>
          </Stack>
        </Card>
        <Card>
          <Stack>
            <Pref label="Hours format">
              <SegmentedControl
                value={me.preferences.hoursFormat}
                onChange={(v) => set('hoursFormat', v as Preferences['hoursFormat'])}
                data={[
                  { value: 'decimal', label: '7.5' },
                  { value: 'hm', label: '7:30' },
                ]}
              />
            </Pref>
            <Pref label="Theme">
              <SegmentedControl
                value={me.preferences.theme}
                onChange={(v) => set('theme', v as Preferences['theme'])}
                data={[
                  { value: 'auto', label: 'System' },
                  { value: 'light', label: 'Light' },
                  { value: 'dark', label: 'Dark' },
                ]}
              />
            </Pref>
            <Pref label="Density" note="Note: Compact applies on tablets and desktops.">
              <SegmentedControl
                value={me.preferences.density}
                onChange={(v) => set('density', v as Preferences['density'])}
                data={[
                  { value: 'comfortable', label: 'Comfortable' },
                  { value: 'compact', label: 'Compact' },
                ]}
              />
            </Pref>
            <Pref label="Start page">
              <SegmentedControl
                value={me.preferences.landing}
                onChange={(v) => set('landing', v as Preferences['landing'])}
                data={[
                  { value: 'home', label: 'Home' },
                  { value: 'time', label: 'This week' },
                ]}
              />
            </Pref>
          </Stack>
        </Card>
      </Stack>
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <Group justify="space-between" wrap="nowrap">
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      <Text size="sm" ta="right">
        {value}
      </Text>
    </Group>
  );
}

function Pref({ label, note, children }: { label: string; note?: string; children: React.ReactNode }) {
  return (
    <Group justify="space-between" wrap="wrap" gap="xs">
      <Stack gap={0}>
        <Text size="sm" fw={500}>
          {label}
        </Text>
        {note && (
          <Text size="xs" c="dimmed">
            {note}
          </Text>
        )}
      </Stack>
      {children}
    </Group>
  );
}
