import { MantineSize, Text } from '@mantine/core';
import { isoWeekNumber } from '@timetrax/shared';
import { fmtRange } from '@/lib/format';

interface Props {
  weekStart: string;
  /** Font size; omit inside text that already sets one (subtitles). */
  size?: MantineSize;
  /** Dates on their own line (narrow lists). */
  stacked?: boolean;
}

/**
 * The dates in bold with a small, light "Week 51" beside them, so the two read apart.
 * Used wherever a week is shown; fmtWeek only where markup can't go (input values).
 */
export function WeekLabel({ weekStart, size, stacked = false }: Props) {
  const week = (
    // Fixed width so dates line up down a list ("Week 9" and "Week 51").
    <Text span fz="0.8em" fw={500} c="dimmed" style={{ whiteSpace: 'nowrap', display: 'inline-block', minWidth: stacked ? undefined : '4.6em' }}>
      Week {isoWeekNumber(weekStart)}
    </Text>
  );
  const dates = (
    <Text span inherit fw={600} c="var(--mantine-color-text)" style={{ whiteSpace: 'nowrap' }}>
      {fmtRange(weekStart)}
    </Text>
  );
  return (
    <Text
      span
      inherit={!size}
      size={size}
      style={stacked ? { display: 'inline-flex', flexDirection: 'column', lineHeight: 1.35 } : { display: 'inline-flex', flexWrap: 'wrap', alignItems: 'baseline', columnGap: '0.4em' }}
    >
      {week}
      {dates}
    </Text>
  );
}
