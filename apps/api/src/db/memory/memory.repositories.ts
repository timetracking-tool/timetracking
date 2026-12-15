import { Injectable, NotFoundException } from '@nestjs/common';
import {
  CellWrite,
  ExpenseHeaderFilter,
  ExpensesRepository,
  ProjectsRepository,
  ReceiptsRepository,
  ReferenceRepository,
  RouteLogRepository,
  StatusReportsRepository,
  StoredCell,
  TimesheetHeaderFilter,
  TimesheetsRepository,
  UsersRepository,
} from '../repositories';
import type {
  ExpenseCategories,
  ExpenseDetails,
  ExpenseHeader,
  ExpenseReceipts,
  ProjectMaster,
  ProjectResources,
  ProjectTasks,
  RouteLog,
  StatusReport,
  TimeSheetHeader,
  UserMaster,
} from '../tables';
import { MemoryDb } from './memory-db';

const sameDay = (a: Date | null, b: Date) => a !== null && a.getTime() === b.getTime();
const copy = <T>(rows: T[]): T[] => rows.map((r) => ({ ...r }));

@Injectable()
export class MemoryUsersRepository extends UsersRepository {
  constructor(private readonly db: MemoryDb) {
    super();
  }
  async findById(id: string) {
    const row = this.db.tables.UserMaster.find((u) => u.usr_ID === id);
    return row && { ...row };
  }
  async findByEmail(email: string) {
    const wanted = email.trim().toLowerCase();
    return copy(this.db.tables.UserMaster.filter((u) => u.usr_Email?.trim().toLowerCase() === wanted));
  }
  async findAll() {
    return copy(this.db.tables.UserMaster);
  }
  async update(id: string, patch: Partial<UserMaster>) {
    const row = this.db.tables.UserMaster.find((u) => u.usr_ID === id);
    if (!row) throw new NotFoundException('User not found.');
    Object.assign(row, patch);
  }
  async insert(row: UserMaster) {
    this.db.tables.UserMaster.push({ ...row });
  }
}

@Injectable()
export class MemoryProjectsRepository extends ProjectsRepository {
  constructor(private readonly db: MemoryDb) {
    super();
  }
  async findProject(id: number) {
    const row = this.db.tables.ProjectMaster.find((p) => p.proj_id === id);
    return row && { ...row };
  }
  async findProjects() {
    return copy(this.db.tables.ProjectMaster);
  }
  async findCustomer(id: number) {
    const row = this.db.tables.CustomerMaster.find((c) => c.cust_Id === id);
    return row && { ...row };
  }
  async findCustomers() {
    return copy(this.db.tables.CustomerMaster);
  }
  async insertProject(row: Omit<ProjectMaster, 'proj_id'>) {
    const created = { ...row, proj_id: this.db.nextId('proj_id') };
    this.db.tables.ProjectMaster.push(created);
    return { ...created };
  }
  async updateProject(id: number, patch: Partial<ProjectMaster>) {
    const row = this.db.tables.ProjectMaster.find((p) => p.proj_id === id);
    if (!row) throw new NotFoundException('Project not found.');
    Object.assign(row, patch);
  }
  async deleteProject(id: number) {
    const t = this.db.tables;
    t.ProjectTasks = t.ProjectTasks.filter((r) => r.task_projectid !== id);
    t.RouteApproval = t.RouteApproval.filter((r) => r.rta_ProjectId !== id);
    t.ProjectResources = t.ProjectResources.filter((r) => r.res_ProjectId !== id);
    t.ProjectMaster = t.ProjectMaster.filter((r) => r.proj_id !== id);
  }
  async findAssignments(filter: { resourceId?: string; projectId?: number }) {
    return copy(
      this.db.tables.ProjectResources.filter(
        (r) =>
          (filter.resourceId === undefined || r.res_ResourceId === filter.resourceId) &&
          (filter.projectId === undefined || r.res_ProjectId === filter.projectId),
      ),
    );
  }
  async updateAssignment(resourceId: string, projectId: number, patch: Partial<ProjectResources>) {
    const row = this.db.tables.ProjectResources.find(
      (r) => r.res_ResourceId === resourceId && r.res_ProjectId === projectId,
    );
    if (!row) throw new NotFoundException('Assignment not found.');
    Object.assign(row, patch);
  }
  async insertAssignment(row: ProjectResources) {
    this.db.tables.ProjectResources.push({ ...row });
  }
  async deleteAssignment(resourceId: string, projectId: number) {
    this.db.tables.ProjectResources = this.db.tables.ProjectResources.filter(
      (r) => !(r.res_ResourceId === resourceId && r.res_ProjectId === projectId),
    );
  }
  async insertTask(row: Omit<ProjectTasks, 'task_id'>) {
    const created = { ...row, task_id: this.db.nextId('task_id') };
    this.db.tables.ProjectTasks.push(created);
    return { ...created };
  }
  async updateTask(id: number, patch: Partial<ProjectTasks>) {
    const row = this.db.tables.ProjectTasks.find((t) => t.task_id === id);
    if (!row) throw new NotFoundException('Task not found.');
    Object.assign(row, patch);
  }
  async deleteTask(id: number) {
    this.db.tables.ProjectTasks = this.db.tables.ProjectTasks.filter((t) => t.task_id !== id);
  }
  async findTasks(projectId: number) {
    return copy(
      this.db.tables.ProjectTasks.filter((t) => t.task_projectid === projectId).sort(
        (a, b) => (a.task_displayOrder ?? 0) - (b.task_displayOrder ?? 0),
      ),
    );
  }
  async findRoute(projectId: number, type: string) {
    const row = this.db.tables.RouteApproval.find(
      (r) => r.rta_ProjectId === projectId && r.rta_ApprovalType === type,
    );
    return row && { ...row };
  }
  async findRoutes() {
    return copy(this.db.tables.RouteApproval);
  }
  async saveRoute(projectId: number, type: string, approvers: string[]) {
    const slots = {
      rta_Route1: approvers[0] ?? null,
      rta_Route2: approvers[1] ?? null,
      rta_Route3: approvers[2] ?? null,
      rta_Route4: approvers[3] ?? null,
      rta_Route5: approvers[4] ?? null,
    };
    const row = this.db.tables.RouteApproval.find((r) => r.rta_ProjectId === projectId && r.rta_ApprovalType === type);
    if (row) Object.assign(row, slots);
    else if (approvers.length) {
      this.db.tables.RouteApproval.push({ rta_RouteId: this.db.nextId('rta_RouteId'), rta_ProjectId: projectId, rta_ApprovalType: type, ...slots });
    }
  }
}

@Injectable()
export class MemoryTimesheetsRepository extends TimesheetsRepository {
  constructor(private readonly db: MemoryDb) {
    super();
  }
  async findHeaderById(id: number) {
    const row = this.db.tables.TimeSheetHeader.find((h) => h.tsh_ID === id);
    return row && { ...row };
  }
  async findHeader(projectId: number, resourceId: string, weekStart: Date) {
    const row = this.db.tables.TimeSheetHeader.find(
      (h) =>
        h.tsh_ProjectID === projectId &&
        h.tsh_ResourceID === resourceId &&
        sameDay(h.tsh_StartWeekDate, weekStart),
    );
    return row && { ...row };
  }
  async findHeaders(f: TimesheetHeaderFilter) {
    return copy(
      this.db.tables.TimeSheetHeader.filter(
        (h) =>
          (f.resourceId === undefined || h.tsh_ResourceID === f.resourceId) &&
          (f.projectId === undefined || h.tsh_ProjectID === f.projectId) &&
          (f.nextApproval === undefined || h.tsh_NextApproval === f.nextApproval) &&
          (f.ids === undefined || f.ids.includes(h.tsh_ID)) &&
          (f.weekStart === undefined || sameDay(h.tsh_StartWeekDate, f.weekStart)),
      ),
    );
  }
  async insertHeader(row: Omit<TimeSheetHeader, 'tsh_ID'>) {
    const header = { ...row, tsh_ID: this.db.nextId('tsh_ID') };
    this.db.tables.TimeSheetHeader.push(header);
    return { ...header };
  }
  async updateHeader(id: number, patch: Partial<TimeSheetHeader>) {
    const row = this.db.tables.TimeSheetHeader.find((h) => h.tsh_ID === id);
    if (!row) throw new NotFoundException('Timesheet not found.');
    Object.assign(row, patch);
    return { ...row };
  }
  async findCells(timesheetId: number): Promise<StoredCell[]> {
    const details = this.db.tables.TimeSheetDetails.filter((d) => d.tsd_ID === timesheetId);
    return details.map((detail) => ({
      detail: { ...detail },
      entries: copy(this.db.tables.TimesheetHrsDescription.filter((e) => e.thd_Line === detail.tsd_LineNo)),
    }));
  }
  async replaceCells(timesheetId: number, cells: CellWrite[]) {
    const t = this.db.tables;
    const details = t.TimeSheetDetails.filter((d) => d.tsd_ID === timesheetId);
    const keyOf = (date: Date, taskId: number) => `${date.getTime()}:${taskId}`;
    const wanted = new Map(cells.map((c) => [keyOf(c.date, c.taskId), c]));

    // Update or clear existing cells.
    for (const detail of details) {
      const cell = wanted.get(keyOf(detail.tsd_date!, detail.tsd_taskID!));
      wanted.delete(keyOf(detail.tsd_date!, detail.tsd_taskID!));
      t.TimesheetHrsDescription = t.TimesheetHrsDescription.filter(
        (e) => e.thd_Line !== detail.tsd_LineNo || e.thd_Type === 'M',
      );
      if (cell) this.insertEntries(detail.tsd_LineNo, cell);
      else if (!t.TimesheetHrsDescription.some((e) => e.thd_Line === detail.tsd_LineNo)) {
        t.TimeSheetDetails = t.TimeSheetDetails.filter((d) => d.tsd_LineNo !== detail.tsd_LineNo);
      }
    }
    // Add new cells.
    for (const cell of wanted.values()) {
      const line = this.db.nextId('tsd_LineNo');
      t.TimeSheetDetails.push({ tsd_ID: timesheetId, tsd_LineNo: line, tsd_date: cell.date, tsd_taskID: cell.taskId });
      this.insertEntries(line, cell);
    }
  }
  async countCellsByTask(taskId: number) {
    return this.db.tables.TimeSheetDetails.filter((d) => d.tsd_taskID === taskId).length;
  }
  private insertEntries(line: number, cell: CellWrite) {
    for (const e of cell.entries) {
      this.db.tables.TimesheetHrsDescription.push({
        thd_ID: this.db.nextId('thd_ID'),
        thd_Line: line,
        thd_Type: e.type,
        thd_Hours: e.hours,
        thd_Description: e.description,
      });
    }
  }
}

@Injectable()
export class MemoryRouteLogRepository extends RouteLogRepository {
  constructor(private readonly db: MemoryDb) {
    super();
  }
  async insert(row: RouteLog) {
    this.db.tables.RouteLog.push({ ...row });
  }
  async findForDocument(approvalId: number, type: string) {
    return copy(
      this.db.tables.RouteLog.filter((r) => r.rtl_ApprovalId === approvalId && r.rtl_ApprovalType === type).sort(
        (a, b) => a.rtl_Date.getTime() - b.rtl_Date.getTime(),
      ),
    );
  }
  async findByApprover(approverId: string) {
    return copy(this.db.tables.RouteLog.filter((r) => r.rtl_ApproverId === approverId));
  }
}

@Injectable()
export class MemoryExpensesRepository extends ExpensesRepository {
  constructor(private readonly db: MemoryDb) {
    super();
  }
  async findHeaderById(id: number) {
    const row = this.db.tables.ExpenseHeader.find((h) => h.exh_ID === id);
    return row && { ...row };
  }
  async findHeader(projectId: number, resourceId: string, fromDate: Date) {
    const row = this.db.tables.ExpenseHeader.find(
      (h) => h.exh_ProjectID === projectId && h.exh_ResourceID === resourceId && sameDay(h.exh_FromDate, fromDate),
    );
    return row && { ...row };
  }
  async findHeaders(f: ExpenseHeaderFilter) {
    return copy(
      this.db.tables.ExpenseHeader.filter(
        (h) =>
          (f.resourceId === undefined || h.exh_ResourceID === f.resourceId) &&
          (f.projectId === undefined || h.exh_ProjectID === f.projectId) &&
          (f.nextApproval === undefined || h.exh_NextApproval === f.nextApproval) &&
          (f.ids === undefined || f.ids.includes(h.exh_ID)),
      ),
    );
  }
  async insertHeader(row: Omit<ExpenseHeader, 'exh_ID'>) {
    const header = { ...row, exh_ID: this.db.nextId('exh_ID') };
    this.db.tables.ExpenseHeader.push(header);
    return { ...header };
  }
  async updateHeader(id: number, patch: Partial<ExpenseHeader>) {
    const row = this.db.tables.ExpenseHeader.find((h) => h.exh_ID === id);
    if (!row) throw new NotFoundException('Expense report not found.');
    Object.assign(row, patch);
    return { ...row };
  }
  async deleteHeader(id: number) {
    this.db.tables.ExpenseHeader = this.db.tables.ExpenseHeader.filter((h) => h.exh_ID !== id);
    this.db.tables.ExpenseDetails = this.db.tables.ExpenseDetails.filter((l) => l.exd_ID !== id);
  }
  async findLines(expenseId: number) {
    return copy(this.db.tables.ExpenseDetails.filter((l) => l.exd_ID === expenseId));
  }
  async replaceLines(expenseId: number, lines: Omit<ExpenseDetails, 'exd_ID'>[]) {
    this.db.tables.ExpenseDetails = [
      ...this.db.tables.ExpenseDetails.filter((l) => l.exd_ID !== expenseId),
      ...lines.map((l) => ({ ...l, exd_ID: expenseId })),
    ];
  }
  async countLinesByCategory(categoryId: number) {
    return this.db.tables.ExpenseDetails.filter((l) => l.exh_ExpenseType === String(categoryId)).length;
  }
}

@Injectable()
export class MemoryReferenceRepository extends ReferenceRepository {
  constructor(private readonly db: MemoryDb) {
    super();
  }
  async findCurrencies() {
    return copy(this.db.tables.CurrencyMaster);
  }
  async findCategories() {
    return copy(this.db.tables.ExpenseCategories);
  }
  async findCategory(id: number) {
    const row = this.db.tables.ExpenseCategories.find((c) => c.ctg_id === id);
    return row && { ...row };
  }
  async insertCategory(row: Omit<ExpenseCategories, 'ctg_id'>) {
    const category = { ...row, ctg_id: this.db.nextId('ctg_id') };
    this.db.tables.ExpenseCategories.push(category);
    return { ...category };
  }
  async updateCategory(id: number, patch: Partial<ExpenseCategories>) {
    const row = this.db.tables.ExpenseCategories.find((c) => c.ctg_id === id);
    if (!row) throw new NotFoundException('Category not found.');
    Object.assign(row, patch);
  }
  async deleteCategory(id: number) {
    this.db.tables.ExpenseCategories = this.db.tables.ExpenseCategories.filter((c) => c.ctg_id !== id);
  }
}

@Injectable()
export class MemoryStatusReportsRepository extends StatusReportsRepository {
  constructor(private readonly db: MemoryDb) {
    super();
  }
  async find(projectId: number, resourceId: string, weekStart: Date) {
    const row = this.db.tables.StatusReport.find(
      (r) => r.SR_ProjectID === projectId && r.SR_ResourceId === resourceId && sameDay(r.SR_StartWeekDate, weekStart),
    );
    return row && { ...row };
  }
  async findForResource(resourceId: string) {
    return copy(this.db.tables.StatusReport.filter((r) => r.SR_ResourceId === resourceId));
  }
  async upsert(row: Omit<StatusReport, 'SR_ID'>) {
    const existing = this.db.tables.StatusReport.find(
      (r) =>
        r.SR_ProjectID === row.SR_ProjectID &&
        r.SR_ResourceId === row.SR_ResourceId &&
        sameDay(r.SR_StartWeekDate, row.SR_StartWeekDate),
    );
    if (existing) {
      Object.assign(existing, row);
      return { ...existing };
    }
    const created = { ...row, SR_ID: this.db.nextId('SR_ID') };
    this.db.tables.StatusReport.push(created);
    return { ...created };
  }
  async countForProject(projectId: number) {
    return this.db.tables.StatusReport.filter((r) => r.SR_ProjectID === projectId).length;
  }
}

@Injectable()
export class MemoryReceiptsRepository extends ReceiptsRepository {
  constructor(private readonly db: MemoryDb) {
    super();
  }
  async findForExpense(expenseId: number) {
    return copy(this.db.tables.ExpenseReceipts.filter((r) => r.ExpenseId === expenseId));
  }
  async findById(id: number) {
    const row = this.db.tables.ExpenseReceipts.find((r) => r.ReceiptId === id);
    return row && { ...row };
  }
  async insert(row: Omit<ExpenseReceipts, 'ReceiptId'>) {
    const receipt = { ...row, ReceiptId: this.db.nextId('ReceiptId') };
    this.db.tables.ExpenseReceipts.push(receipt);
    return { ...receipt };
  }
  async delete(id: number) {
    this.db.tables.ExpenseReceipts = this.db.tables.ExpenseReceipts.filter((r) => r.ReceiptId !== id);
  }
}
