import { Alert } from '@mantine/core';
import { useNetwork } from '@mantine/hooks';
import { IconCloudOff } from '@tabler/icons-react';

/** Shown while the device is offline (§7.9). */
export function OfflineBanner({ unsynced }: { unsynced: number }) {
  const { online } = useNetwork();
  if (online) return null;
  return (
    <Alert color="gray" icon={<IconCloudOff size={18} />} mb="md" p="xs" role="status" title="You're offline">
      Note: hours and receipts stay on this device and sync when you're back online.
      {unsynced > 0 && ` ${unsynced} waiting.`}
    </Alert>
  );
}
