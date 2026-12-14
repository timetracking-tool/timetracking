import { SimpleGrid, Text, UnstyledButton } from '@mantine/core';
import { todayIso } from '@timetrax/shared';
import { fmtDayLong, fmtHours, fmtWeekday } from '@/lib/format';

interface Props {
  days: string[];
  totals: Record<string, number>;
  selected: string;
  onSelect: (day: string) => void;
}

/** Seven day chips with daily totals (C2, C8). Today is outlined; the selected day is filled. */
export function DayStrip({ days, totals, selected, onSelect }: Props) {
  const today = todayIso();
  return (
    <SimpleGrid cols={7} spacing={4} role="tablist" aria-label="Days of the week">
      {days.map((d) => {
        const active = d === selected;
        const total = totals[d] ?? 0;
        return (
          <UnstyledButton
            key={d}
            role="tab"
            aria-selected={active}
            aria-label={`${fmtDayLong(d)}, ${fmtHours(total)} hours`}
            onClick={() => onSelect(d)}
            style={{
              height: 56,
              borderRadius: 10,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              background: active ? 'var(--tt-gradient-solid)' : 'var(--mantine-color-default-hover)',
              boxShadow: active ? '0 6px 16px -6px rgba(32, 137, 159, 0.55)' : undefined,
              color: active ? 'white' : undefined,
              border: d === today && !active ? '1px dashed var(--mantine-color-anchor)' : '1px solid transparent',
            }}
          >
            <Text size="xs" c={active ? 'white' : 'dimmed'} lh={1.2}>
              {fmtWeekday(d)} {Number(d.slice(8))}
            </Text>
            <Text size="sm" fw={700} className="num" lh={1.3}>
              {total ? fmtHours(total) : '–'}
            </Text>
          </UnstyledButton>
        );
      })}
    </SimpleGrid>
  );
}
