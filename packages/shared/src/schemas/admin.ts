import { z } from 'zod';
import { isoDate } from './common';

export const adminTodo = z.object({
  group: z.enum(['fixNow', 'comingUp']),
  /** Tile heading: what's inside, e.g. "Missing timesheets". */
  title: z.string(),
  /** One line under the total, e.g. "Last week, not sent". */
  detail: z.string(),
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

export const userType = z.enum(['Resource', 'Administrator']);
export type UserType = z.infer<typeof userType>;

export const employment = z.enum(['Employee', 'Contractor']);
export type Employment = z.infer<typeof employment>;

/** One ProjectResources row: a person on a project between two dates. */
export const assignment = z.object({
  resourceId: z.string(),
  resourceName: z.string(),
  projectId: z.number(),
  projectName: z.string(),
  customerName: z.string(),
  from: isoDate.nullable(),
  to: isoDate.nullable(),
  current: z.boolean(),
  /** Timesheets or expenses exist: the row can be ended but not removed. */
  hasTime: z.boolean(),
});
export type Assignment = z.infer<typeof assignment>;

const dateOrder = (v: { from: string | null; to: string | null }) => !v.from || !v.to || v.from <= v.to;

export const saveAssignment = z
  .object({ resourceId: z.string().min(1), projectId: z.number().int(), from: isoDate.nullable(), to: isoDate.nullable() })
  .refine(dateOrder, { message: 'The end date is before the start date.', path: ['to'] });
export type SaveAssignment = z.infer<typeof saveAssignment>;

export const assignmentDates = z
  .object({ from: isoDate.nullable(), to: isoDate.nullable() })
  .refine(dateOrder, { message: 'The end date is before the start date.', path: ['to'] });
export type AssignmentDates = z.infer<typeof assignmentDates>;

export const userDetail = z.object({
  userId: z.string(),
  name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  country: z.string().nullable(),
  type: userType,
  active: z.boolean(),
  inactiveDate: isoDate.nullable(),
  srLead: z.boolean(),
  employment: employment.nullable(),
  startDate: isoDate.nullable(),
  contractingCompany: z.string(),
  managerId: z.string().nullable(),
  substituteId: z.string().nullable(),
  assignments: z.array(assignment),
  routes: z.array(z.object({ projectId: z.number(), projectName: z.string(), customerName: z.string(), docType: z.enum(['timesheet', 'expense']) })),
});
export type UserDetail = z.infer<typeof userDetail>;

export const saveUser = z.object({
  name: z.string().trim().min(1, 'Enter a name.').max(50),
  email: z.string().trim().email('Enter a valid email.').max(100).nullable(),
  phone: z.string().trim().max(50).nullable(),
  country: z.string().trim().length(2, 'Use a 2-letter country code.').nullable(),
  type: userType,
  srLead: z.boolean(),
  employment: employment.nullable(),
  startDate: isoDate.nullable(),
  contractingCompany: z.string().trim().max(50),
  managerId: z.string().nullable(),
  substituteId: z.string().nullable(),
});
export type SaveUser = z.infer<typeof saveUser>;

export const createUser = saveUser.extend({
  userId: z
    .string()
    .trim()
    .min(1, 'Enter a user id.')
    .max(10, 'Keep the user id to 10 characters.')
    .regex(/^[A-Za-z0-9._-]+$/, 'Use letters, digits, dot, dash or underscore.'),
});
export type CreateUser = z.infer<typeof createUser>;

export const customerOption = z.object({ id: z.number(), name: z.string(), active: z.boolean() });
export type CustomerOption = z.infer<typeof customerOption>;

export const projectTask = z.object({
  taskId: z.number(),
  name: z.string(),
  description: z.string().nullable(),
  /** Holiday and Vacation: system rows, locked. */
  isLeave: z.boolean(),
  hasTime: z.boolean(),
});
export type ProjectTask = z.infer<typeof projectTask>;

export const saveTask = z.object({
  name: z.string().trim().min(1, 'Give the task a name.').max(100),
  description: z.string().trim().max(1000).nullable(),
});
export type SaveTask = z.infer<typeof saveTask>;

export const taskOrder = z.object({ taskIds: z.array(z.number().int()).min(1) });
export type TaskOrder = z.infer<typeof taskOrder>;

export const projectDetail = z.object({
  projectId: z.number(),
  name: z.string(),
  customerId: z.number(),
  customerName: z.string(),
  description: z.string().nullable(),
  active: z.boolean(),
  startDate: isoDate.nullable(),
  endDate: isoDate.nullable(),
  managerId: z.string().nullable(),
  expensesAllowed: z.boolean(),
  statusReportRequired: z.boolean(),
  tasks: z.array(projectTask),
  team: z.array(assignment),
  routes: z.object({ timesheet: z.array(z.string()), expense: z.array(z.string()) }),
  usage: z.object({ timesheets: z.number(), expenses: z.number(), statusReports: z.number() }),
  /** Documents waiting for approval; they keep the route they were submitted with. */
  inFlight: z.number(),
  canDelete: z.boolean(),
});
export type ProjectDetail = z.infer<typeof projectDetail>;

export const saveProject = z
  .object({
    name: z.string().trim().min(1, 'Give the project a name.').max(50),
    customerId: z.number().int({ message: 'Choose a customer.' }),
    description: z.string().trim().max(5000).nullable(),
    startDate: isoDate.nullable(),
    endDate: isoDate.nullable(),
    managerId: z.string().nullable(),
    expensesAllowed: z.boolean(),
    statusReportRequired: z.boolean(),
  })
  .refine((v) => !v.startDate || !v.endDate || v.startDate <= v.endDate, { message: 'The end date is before the start date.', path: ['endDate'] });
export type SaveProject = z.infer<typeof saveProject>;

const approvers = z
  .array(z.string().min(1))
  .max(5, 'A route has at most 5 approvers.')
  .refine((ids) => new Set(ids).size === ids.length, 'Each approver can appear only once.');

export const saveRoutes = z.object({ timesheet: approvers, expense: approvers });
export type SaveRoutes = z.infer<typeof saveRoutes>;

export const projectStatusChange = z.object({ active: z.boolean() });
export type ProjectStatusChange = z.infer<typeof projectStatusChange>;
