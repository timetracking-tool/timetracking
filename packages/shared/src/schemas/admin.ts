import { z } from 'zod';
import { isoDate } from './common';

export const adminTodo = z.object({
  group: z.enum(['fixNow', 'comingUp']),
  text: z.string(),
  count: z.number(),
  action: z.string(),
  link: z.string(),
});
export type AdminTodo = z.infer<typeof adminTodo>;

export const adminHome = z.object({ todos: z.array(adminTodo) });
export type AdminHome = z.infer<typeof adminHome>;

export const adminUser = z.object({
  userId: z.string(),
  name: z.string(),
  email: z.string().nullable(),
  type: z.string(),
  employment: z.string().nullable(),
  status: z.string(),
  active: z.boolean(),
  manager: z.string().nullable(),
  projectCount: z.number(),
  onRoutes: z.number(),
});
export type AdminUser = z.infer<typeof adminUser>;

export const userStatusChange = z.object({
  active: z.boolean(),
  reason: z.string().trim().max(500).optional(),
});
export type UserStatusChange = z.infer<typeof userStatusChange>;

export const adminProject = z.object({
  projectId: z.number(),
  projectName: z.string(),
  customerName: z.string(),
  status: z.string(),
  active: z.boolean(),
  startDate: isoDate.nullable(),
  endDate: isoDate.nullable(),
  manager: z.string().nullable(),
  hasTimesheetRoute: z.boolean(),
  hasExpenseRoute: z.boolean(),
  teamSize: z.number(),
});
export type AdminProject = z.infer<typeof adminProject>;

export const expenseCategory = z.object({
  id: z.number(),
  name: z.string(),
  group: z.string().nullable(),
  paidBy: z.enum(['self', 'company']),
  accountCode: z.string().nullable(),
  usedOn: z.number(),
});
export type ExpenseCategory = z.infer<typeof expenseCategory>;

export const saveExpenseCategory = z.object({
  name: z.string().trim().min(1, 'Give the category a name.').max(50),
  group: z.string().trim().max(30).nullable(),
  paidBy: z.enum(['self', 'company']),
  accountCode: z.string().trim().max(100).nullable(),
});
export type SaveExpenseCategory = z.infer<typeof saveExpenseCategory>;

export const workItemStatus = z.enum(['pending', 'draft', 'rejected', 'approved', 'all']);
export type WorkItemStatus = z.infer<typeof workItemStatus>;
