import { z } from 'zod';
import { isoDate, statusInfo } from './common';

export const myHoursPeriod = z.enum(['4w', 'month', 'year']);
export type MyHoursPeriod = z.infer<typeof myHoursPeriod>;

export const myHours = z.object({
  period: myHoursPeriod,
  from: isoDate,
  to: isoDate,
  total: z.number(),
  billable: z.number(),
  leaveHours: z.number(),
  byProject: z.array(z.object({ projectName: z.string(), customerName: z.string(), hours: z.number() })),
  byWeek: z.array(
    z.object({
      weekStart: isoDate,
      hours: z.number(),
      /** Worst status across the week's timesheets. */
      status: statusInfo.nullable(),
    }),
  ),
});
export type MyHours = z.infer<typeof myHours>;
