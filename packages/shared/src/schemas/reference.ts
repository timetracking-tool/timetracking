import { z } from 'zod';

export const currency = z.object({ code: z.string(), description: z.string(), base: z.boolean() });
export type Currency = z.infer<typeof currency>;

export const expenseCategoryOption = z.object({
  id: z.number(),
  name: z.string(),
  group: z.string().nullable(),
  defaultPaidBy: z.enum(['self', 'company']),
});
export type ExpenseCategoryOption = z.infer<typeof expenseCategoryOption>;
