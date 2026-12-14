import { Button, Group, Paper, Text } from '@mantine/core';

interface Props {
  visible: boolean;
  onSave: () => void;
  onDiscard?: () => void;
  saving?: boolean;
  saveLabel?: string;
  message?: string;
  disabled?: boolean;
}

/** Sticky bar for editor forms: shown while there are unsaved changes. */
export function SaveBar({ visible, onSave, onDiscard, saving, saveLabel = 'Save', message = 'You have unsaved changes', disabled }: Props) {
  if (!visible) return null;
  return (
    <Paper
      shadow="md"
      p="sm"
      withBorder
      style={{ position: 'sticky', bottom: 'calc(var(--app-shell-footer-offset, 0px) + 12px)', marginTop: 16, zIndex: 20 }}
    >
      <Group justify="space-between" wrap="nowrap">
        <Text size="sm" c="dimmed">
          {message}
        </Text>
        <Group gap="xs" wrap="nowrap">
          {onDiscard && (
            <Button variant="default" onClick={onDiscard} disabled={saving}>
              Discard
            </Button>
          )}
          <Button onClick={onSave} loading={saving} disabled={disabled}>
            {saveLabel}
          </Button>
        </Group>
      </Group>
    </Paper>
  );
}
