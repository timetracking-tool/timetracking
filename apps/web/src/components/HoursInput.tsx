import { ActionIcon, Chip, Group, NumberInput } from '@mantine/core';
import { IconMinus, IconPlus } from '@tabler/icons-react';

interface Props {
  value: number;
  onChange: (v: number) => void;
  label?: string;
  /** Accessible name when the visible heading sits outside the input. */
  ariaLabel?: string;
  error?: string;
  disabled?: boolean;
  steppers?: boolean;
  autoFocus?: boolean;
}

const clamp = (v: number) => Math.min(24, Math.max(0, Math.round(v * 100) / 100));

/** Decimal hours 0–24 with the phone's decimal keypad (inputmode="decimal"). */
export function HoursInput({ value, onChange, label, ariaLabel, error, disabled, steppers = true, autoFocus }: Props) {
  return (
    <Group gap={6} align="flex-end" wrap="nowrap">
      {steppers && (
        <ActionIcon variant="default" size={44} onClick={() => onChange(clamp(value - 0.5))} disabled={disabled || value <= 0} aria-label="Half an hour less">
          <IconMinus size={18} />
        </ActionIcon>
      )}
      <NumberInput
        label={label}
        value={value || ''}
        onChange={(v) => onChange(clamp(typeof v === 'number' ? v : Number(v) || 0))}
        min={0}
        max={24}
        decimalScale={2}
        allowNegative={false}
        hideControls
        inputMode="decimal"
        w={96}
        size="md"
        error={error}
        disabled={disabled}
        autoFocus={autoFocus}
        aria-label={label ? undefined : ariaLabel}
        styles={{ input: { textAlign: 'center', fontWeight: 600, fontVariantNumeric: 'tabular-nums' } }}
      />
      {steppers && (
        <ActionIcon variant="default" size={44} onClick={() => onChange(clamp(value + 0.5))} disabled={disabled || value >= 24} aria-label="Half an hour more">
          <IconPlus size={18} />
        </ActionIcon>
      )}
    </Group>
  );
}

const PICKS = [0.5, 1, 2, 4, 8];

/** One-tap hours (F3 default: quick picks in 0.5 steps). */
export function HoursQuickPick({ value, onPick, disabled }: { value: number; onPick: (v: number) => void; disabled?: boolean }) {
  return (
    <Group gap={6}>
      {PICKS.map((p) => (
        <Chip key={p} checked={value === p} onChange={() => onPick(p)} disabled={disabled} size="sm" variant="outline">
          {p}
        </Chip>
      ))}
    </Group>
  );
}
