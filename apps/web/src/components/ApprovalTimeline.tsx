import { Text, ThemeIcon, Timeline } from '@mantine/core';
import { IconArrowBackUp, IconCheck, IconClock } from '@tabler/icons-react';
import type { TimelineStep } from '@timetrax/shared';
import { daysBetween, todayIso } from '@timetrax/shared';
import { fmtStamp, plural } from '@/lib/format';

/** Submitted → each route level → Approved, with who and when (NF-10). */
export function ApprovalTimeline({ steps }: { steps: TimelineStep[] }) {
  const active = steps.reduce((last, s, i) => (s.state === 'done' || s.state === 'rejected' ? i : last), -1);
  return (
    <Timeline active={active} bulletSize={24} lineWidth={2}>
      {steps.map((s, i) => (
        <Timeline.Item
          key={i}
          title={<Text fw={600} size="sm">{s.state === 'current' ? `${s.label} · waiting` : s.label}</Text>}
          color={s.state === 'rejected' ? 'red' : s.state === 'current' ? 'orange' : undefined}
          bullet={
            s.state === 'done' ? (
              <IconCheck size={14} />
            ) : s.state === 'rejected' ? (
              <IconArrowBackUp size={14} />
            ) : s.state === 'current' ? (
              <ThemeIcon size={22} radius="xl" color="orange" variant="light">
                <IconClock size={14} />
              </ThemeIcon>
            ) : undefined
          }
        >
          <Text size="xs" c="dimmed">
            {s.state === 'current' && s.at
              ? `Waiting since ${fmtStamp(s.at)} (${plural(Math.max(0, daysBetween(s.at.slice(0, 10), todayIso())), 'day')})`
              : s.at
                ? fmtStamp(s.at)
                : s.state === 'todo'
                  ? 'Not yet'
                  : ''}
          </Text>
        </Timeline.Item>
      ))}
    </Timeline>
  );
}
