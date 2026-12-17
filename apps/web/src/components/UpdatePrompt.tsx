import { Affix, Button, Group, Paper, Text } from '@mantine/core';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useIsPhone } from '@/lib/responsive';

const CHECK_EVERY_MS = 60 * 60 * 1000;

/** Registers the service worker and asks before switching to a new version, so open edits aren't lost. */
export function UpdatePrompt() {
  const phone = useIsPhone();
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    // Tabs stay open for days; look for a new version every hour.
    onRegisteredSW(_url, registration) {
      if (registration) setInterval(() => void registration.update(), CHECK_EVERY_MS);
    },
  });

  if (!needRefresh) return null;
  return (
    <Affix position={{ bottom: phone ? 76 : 20, left: 16, right: phone ? 16 : undefined }} zIndex={300}>
      <Paper withBorder shadow="md" radius="md" p="sm" role="status">
        <Group gap="sm" wrap="nowrap" justify="space-between">
          <Text size="sm">New version available</Text>
          <Group gap="xs" wrap="nowrap">
            <Button size="xs" variant="subtle" onClick={() => setNeedRefresh(false)}>
              Later
            </Button>
            <Button size="xs" onClick={() => void updateServiceWorker(true)}>
              Reload
            </Button>
          </Group>
        </Group>
      </Paper>
    </Affix>
  );
}
