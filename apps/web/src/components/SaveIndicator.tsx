import { Group, Loader, Text } from '@mantine/core';
import { IconAlertTriangle, IconCheck, IconCloudOff, IconGitCompare } from '@tabler/icons-react';
import { fmtTime } from '@/lib/format';
import type { WeekSync } from '@/lib/offline/drafts';

export type SaveState = WeekSync | { kind: 'pending' };

/** "Saving…", "Saved 10:42", "Offline: saved on this device" or what went wrong (P3: never lose work). */
export function SaveIndicator({ state }: { state: SaveState }) {
  if (state.kind === 'idle') return null;
  if (state.kind === 'saving' || state.kind === 'pending') {
    return (
      <Group gap={6} aria-live="polite">
        <Loader size={12} />
        <Text size="sm" c="dimmed">
          Saving…
        </Text>
      </Group>
    );
  }
  if (state.kind === 'offline') {
    return (
      <Group gap={6} aria-live="polite">
        <IconCloudOff size={16} color="var(--tt-muted)" />
        <Text size="sm" c="dimmed">
          Offline: saved on this device
        </Text>
      </Group>
    );
  }
  if (state.kind === 'conflict') {
    return (
      <Group gap={6} aria-live="assertive">
        <IconGitCompare size={16} color="var(--mantine-color-orange-7)" />
        <Text size="sm" c="var(--mantine-color-orange-8)">
          Changed elsewhere
        </Text>
      </Group>
    );
  }
  if (state.kind === 'error') {
    return (
      <Group gap={6} aria-live="assertive">
        <IconAlertTriangle size={16} color="var(--mantine-color-red-7)" />
        <Text size="sm" c="var(--tt-danger)">
          Not saved: {state.message}
        </Text>
      </Group>
    );
  }
  return (
    <Group gap={6} aria-live="polite">
      <IconCheck size={16} color="var(--mantine-color-green-8)" />
      <Text size="sm" c="dimmed">
        Saved {fmtTime(state.at)}
      </Text>
    </Group>
  );
}
