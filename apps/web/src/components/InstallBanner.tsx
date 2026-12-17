import { Button, CloseButton, Group, Image, Paper, Stack, Text } from '@mantine/core';
import { useState, useSyncExternalStore } from 'react';
import { dismissInstall, installOffer, installState, isDismissed, isIos, isStandalone, visitCount } from '@/lib/install';
import { useIsPhone } from '@/lib/responsive';

/** "Install Timetrax" on phones from the second visit (§7.9). */
export function InstallBanner() {
  const phone = useIsPhone();
  const prompt = useSyncExternalStore(installState.subscribe, installState.deferredPrompt);
  const installed = useSyncExternalStore(installState.subscribe, installState.installed);
  const [dismissed, setDismissed] = useState(isDismissed);

  const offer = installOffer({
    phone,
    visits: visitCount(),
    dismissed,
    standalone: isStandalone(),
    installed,
    hasPrompt: prompt !== null,
    ios: isIos(),
  });
  if (!offer) return null;

  const dismiss = () => {
    dismissInstall();
    setDismissed(true);
  };
  const install = async () => {
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === 'dismissed') dismiss();
  };

  return (
    <Paper withBorder radius="md" p="sm" mb="md" role="region" aria-label="Install Timetrax">
      <Group wrap="nowrap" align="flex-start" gap="sm">
        <Image src="/pwa-192x192.png" alt="" w={40} h={40} radius="sm" />
        <Stack gap={2} style={{ flex: 1 }}>
          <Text fw={600} size="sm">
            Install Timetrax
          </Text>
          {offer === 'ios' && (
            <Text size="xs" c="dimmed">
              Note: tap Share, then Add to Home Screen.
            </Text>
          )}
          {offer === 'prompt' && (
            <Group gap="xs" mt={6}>
              <Button size="xs" onClick={() => void install()}>
                Install
              </Button>
              <Button size="xs" variant="subtle" onClick={dismiss}>
                Not now
              </Button>
            </Group>
          )}
        </Stack>
        {offer === 'ios' && <CloseButton aria-label="Not now" onClick={dismiss} />}
      </Group>
    </Paper>
  );
}
