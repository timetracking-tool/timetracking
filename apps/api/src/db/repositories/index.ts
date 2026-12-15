/**
 * Data access contracts. Services depend on these abstract classes only.
 * Today they're bound to the in-memory store (db/memory); a SQL Server
 * implementation (Kysely over the same tables) replaces the bindings later.
 */
import type {
  CurrencyMaster,
  CustomerMaster,
  ExpenseCategories,
  ExpenseDetails,
  ExpenseHeader,
  ExpenseReceipts,
  ProjectMaster,
  ProjectResources,
  ProjectTasks,
  RouteApproval,
  RouteLog,
  StatusReport,
  TimeSheetDetails,
  TimeSheetHeader,
  TimesheetHrsDescription,
  UserMaster,
} from '../tables';

export abstract class UsersRepository {
  abstract findById(id: string): Promise<UserMaster | undefined>;
  /** Case-insensitive, ignoring surrounding spaces. Sign-in matches on this. */
  abstract findByEmail(email: string): Promise<UserMaster[]>;
  abstract findAll(): Promise<UserMaster[]>;
  abstract update(id: string, patch: Partial<UserMaster>): Promise<void>;
  abstract insert(row: UserMaster): Promise<void>;
}

export abstract class ProjectsRepository {
  abstract findProject(id: number): Promise<ProjectMaster | undefined>;
  abstract findProjects(): Promise<ProjectMaster[]>;
  abstract findCustomer(id: number): Promise<CustomerMaster | undefined>;
  abstract findCustomers(): Promise<CustomerMaster[]>;
  abstract insertProject(row: Omit<ProjectMaster, 'proj_id'>): Promise<ProjectMaster>;
  abstract updateProject(id: number, patch: Partial<ProjectMaster>): Promise<void>;
  /** Removes the project with its tasks, routes and assignments. Callers check it's unused. */
  abstract deleteProject(id: number): Promise<void>;
  abstract findAssignments(filter: { resourceId?: string; projectId?: number }): Promise<ProjectResources[]>;
  abstract updateAssignment(resourceId: string, projectId: number, patch: Partial<ProjectResources>): Promise<void>;
  abstract insertAssignment(row: ProjectResources): Promise<void>;
  abstract deleteAssignment(resourceId: string, projectId: number): Promise<void>;
  /** Ordered by task_displayOrder. */
  abstract findTasks(projectId: number): Promise<ProjectTasks[]>;
  abstract insertTask(row: Omit<ProjectTasks, 'task_id'>): Promise<ProjectTasks>;
  abstract updateTask(id: number, patch: Partial<ProjectTasks>): Promise<void>;
  abstract deleteTask(id: number): Promise<void>;
  abstract findRoute(projectId: number, type: string): Promise<RouteApproval | undefined>;
  abstract findRoutes(): Promise<RouteApproval[]>;
  /** Updates the project's route row for the type, or inserts one. An empty list clears the slots. */
  abstract saveRoute(projectId: number, type: string, approvers: string[]): Promise<void>;
}

/** A timesheet cell as stored: one detail row plus its B/N/M rows. */
export interface StoredCell {
  detail: TimeSheetDetails;
  entries: TimesheetHrsDescription[];
}

export interface CellWrite {
  date: Date;
  taskId: number;
  entries: { type: 'B' | 'N'; hours: number; description: string }[];
}

export interface TimesheetHeaderFilter {
  resourceId?: string;
  projectId?: number;
  nextApproval?: string;
  ids?: number[];
  weekStart?: Date;
}

export abstract class TimesheetsRepository {
  abstract findHeaderById(id: number): Promise<TimeSheetHeader | undefined>;
  abstract findHeader(projectId: number, resourceId: string, weekStart: Date): Promise<TimeSheetHeader | undefined>;
  abstract findHeaders(filter: TimesheetHeaderFilter): Promise<TimeSheetHeader[]>;
  abstract insertHeader(row: Omit<TimeSheetHeader, 'tsh_ID'>): Promise<TimeSheetHeader>;
  abstract updateHeader(id: number, patch: Partial<TimeSheetHeader>): Promise<TimeSheetHeader>;
  abstract findCells(timesheetId: number): Promise<StoredCell[]>;
  /** Makes the stored B/N rows match `cells`; keeps M rows and existing line numbers. */
  abstract replaceCells(timesheetId: number, cells: CellWrite[]): Promise<void>;
  abstract countCellsByTask(taskId: number): Promise<number>;
}

export abstract class RouteLogRepository {
  abstract insert(row: RouteLog): Promise<void>;
  abstract findForDocument(approvalId: number, type: string): Promise<RouteLog[]>;
  abstract findByApprover(approverId: string): Promise<RouteLog[]>;
}

export interface ExpenseHeaderFilter {
  resourceId?: string;
  projectId?: number;
  nextApproval?: string;
  ids?: number[];
}

export abstract class ExpensesRepository {
  abstract findHeaderById(id: number): Promise<ExpenseHeader | undefined>;
  abstract findHeader(projectId: number, resourceId: string, fromDate: Date): Promise<ExpenseHeader | undefined>;
  abstract findHeaders(filter: ExpenseHeaderFilter): Promise<ExpenseHeader[]>;
  abstract insertHeader(row: Omit<ExpenseHeader, 'exh_ID'>): Promise<ExpenseHeader>;
  abstract updateHeader(id: number, patch: Partial<ExpenseHeader>): Promise<ExpenseHeader>;
  abstract deleteHeader(id: number): Promise<void>;
  abstract findLines(expenseId: number): Promise<ExpenseDetails[]>;
  /** ExpenseDetails has no line key, so lines are replaced as a set. */
  abstract replaceLines(expenseId: number, lines: Omit<ExpenseDetails, 'exd_ID'>[]): Promise<void>;
  abstract countLinesByCategory(categoryId: number): Promise<number>;
}

export abstract class ReceiptsRepository {
  abstract findForExpense(expenseId: number): Promise<ExpenseReceipts[]>;
  abstract findById(id: number): Promise<ExpenseReceipts | undefined>;
  abstract insert(row: Omit<ExpenseReceipts, 'ReceiptId'>): Promise<ExpenseReceipts>;
  abstract delete(id: number): Promise<void>;
}

export abstract class ReferenceRepository {
  abstract findCurrencies(): Promise<CurrencyMaster[]>;
  abstract findCategories(): Promise<ExpenseCategories[]>;
  abstract findCategory(id: number): Promise<ExpenseCategories | undefined>;
  abstract insertCategory(row: Omit<ExpenseCategories, 'ctg_id'>): Promise<ExpenseCategories>;
  abstract updateCategory(id: number, patch: Partial<ExpenseCategories>): Promise<void>;
  abstract deleteCategory(id: number): Promise<void>;
}

export abstract class StatusReportsRepository {
  abstract find(projectId: number, resourceId: string, weekStart: Date): Promise<StatusReport | undefined>;
  abstract findForResource(resourceId: string): Promise<StatusReport[]>;
  abstract upsert(row: Omit<StatusReport, 'SR_ID'>): Promise<StatusReport>;
  abstract countForProject(projectId: number): Promise<number>;
}
