import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  CreateExpenseReport,
  ExpenseLine,
  ExpenseReport,
  ExpenseReportSummary,
  isEditableStatus,
  SaveExpenseReport,
  StatusCode,
  statusFromCode,
  TimesheetFilter,
  weekDays,
  weekEndOf,
} from '@timetrax/shared';
import { fromIso, isoOf, round2 } from '../../common/dates';
import { ExpensesRepository, ProjectsRepository, ReferenceRepository, TimesheetsRepository } from '../../db/repositories';
import { ExpenseHeader, RouteType, UserMaster } from '../../db/tables';
import { compactRoute, recallRefusal, routeOfApproval, toSlots, WorkflowService } from '../workflow/workflow.service';
import { ReceiptsService } from './receipts.service';

export const expenseRoute = (h: ExpenseHeader) =>
  compactRoute([h.exh_Route1, h.exh_Route2, h.exh_Route3, h.exh_Route4, h.exh_Route5]);

@Injectable()
export class ExpensesService {
  constructor(
    private readonly expenses: ExpensesRepository,
    private readonly projects: ProjectsRepository,
    private readonly reference: ReferenceRepository,
    private readonly timesheets: TimesheetsRepository,
    private readonly workflow: WorkflowService,
    private readonly receipts: ReceiptsService,
  ) {}

  async list(user: UserMaster, filter: TimesheetFilter): Promise<ExpenseReportSummary[]> {
    const names = await this.workflow.names();
    const headers = await this.expenses.findHeaders({ resourceId: user.usr_ID });
    const result: ExpenseReportSummary[] = [];
    for (const h of headers) {
      const status = statusFromCode(h.exh_Status);
      const keep =
        filter === 'all' ||
        (filter === 'approved' && status === 'approved') ||
        (filter === 'rejected' && status === 'rejected') ||
        (filter === 'open' && status !== 'approved');
      if (!keep) continue;
      const { projectName, customerName, expenseCurrency } = await this.context(h, user.usr_ID);
      const lines = await this.expenses.findLines(h.exh_ID);
      result.push({
        id: h.exh_ID,
        projectId: h.exh_ProjectID,
        projectName,
        customerName,
        weekStart: isoOf(h.exh_FromDate),
        weekEnd: isoOf(h.exh_ToDate ?? fromIso(weekEndOf(isoOf(h.exh_FromDate)))),
        description: h.exh_Description,
        currency: h.exh_Currency?.trim() ?? 'USD',
        total: round2(h.exh_TotalAmount ?? 0),
        expenseCurrency,
        convertedTotal: round2(h.exh_ConvertedAmount ?? h.exh_TotalAmount ?? 0),
        lineCount: lines.length,
        status: this.workflow.statusInfo(h.exh_Status, expenseRoute(h), h.exh_NextApproval, h.exh_paid, names),
        rejectComments: status === 'rejected' ? h.exh_RejectComments : null,
        neverSubmitted: !h.exh_SubmittedDate,
      });
    }
    return result.sort((a, b) => b.weekStart.localeCompare(a.weekStart));
  }

  async create(user: UserMaster, req: CreateExpenseReport): Promise<ExpenseReport> {
    const project = await this.projects.findProject(req.projectId);
    const [assignment] = await this.projects.findAssignments({ resourceId: user.usr_ID, projectId: req.projectId });
    if (!project || !assignment) throw new BadRequestException("You're not assigned to that project.");
    if (project.proj_Expense?.trim() !== 'Yes') throw new BadRequestException(`${project.proj_name} doesn't allow expenses.`);
    const from = fromIso(req.weekStart);
    const existing = await this.expenses.findHeader(req.projectId, user.usr_ID, from);
    if (existing) throw new ConflictException({ title: 'There is already a report for that week.', errors: [{ path: 'id', message: String(existing.exh_ID) }] });

    const header = await this.expenses.insertHeader({
      exh_Description: req.description,
      exh_Currency: req.currency,
      exh_ProjectID: req.projectId,
      exh_ResourceID: user.usr_ID,
      exh_FromDate: from,
      exh_ToDate: fromIso(weekEndOf(req.weekStart)),
      exh_DueDate: fromIso(weekEndOf(req.weekStart)),
      exh_RouteID: null,
      exh_TotalAmount: 0,
      exh_SubmittedDate: null,
      exh_Status: StatusCode.New,
      exh_ApprovedBy: null,
      exh_StatusDate: new Date(),
      exh_NextApproval: null,
      exh_Route1: null,
      exh_Route2: null,
      exh_Route3: null,
      exh_Route4: null,
      exh_Route5: null,
      exh_RejectComments: null,
      exh_ConversionRate: null,
      exh_ConvertedAmount: 0,
      exh_InvoiceNo: '',
      exh_paid: 'N',
      exh_approvedDate: null,
      exh_rejectedDate: null,
      exh_resubmittedDate: null,
      exh_googledrivelink: null,
    });
    // Keep legacy's expense flag on the week's timesheet meaningful.
    const ts = await this.timesheets.findHeader(req.projectId, user.usr_ID, from);
    if (ts) await this.timesheets.updateHeader(ts.tsh_ID, { tsh_ExpenseFlag: 'Yes', tsh_ExpenseID: header.exh_ID });
    return this.get(user, header.exh_ID);
  }

  async get(user: UserMaster, id: number): Promise<ExpenseReport> {
    const h = await this.owned(user, id);
    return this.toReport(h, user.usr_ID);
  }

  async save(user: UserMaster, id: number, req: SaveExpenseReport): Promise<ExpenseReport> {
    const h = await this.owned(user, id);
    if (!isEditableStatus(statusFromCode(h.exh_Status))) throw new ConflictException('Submitted reports can’t be changed.');
    const { expenseCurrency } = await this.context(h, user.usr_ID);
    const needsRate = req.currency.trim() !== expenseCurrency;
    if (needsRate && !req.conversionRate) {
      throw new BadRequestException({ title: 'Enter the conversion rate.', errors: [{ path: 'conversionRate', message: `Enter 1 ${expenseCurrency} in ${req.currency}.` }] });
    }
    const days = new Set(weekDays(isoOf(h.exh_FromDate)));
    const categories = new Map((await this.reference.findCategories()).map((c) => [c.ctg_id, c]));
    req.lines.forEach((l, i) => {
      if (!days.has(l.date)) throw new BadRequestException({ title: 'Line dates must be in the report’s week.', errors: [{ path: `lines.${i}.date`, message: 'Select a day in this week.' }] });
      const category = categories.get(l.categoryId);
      if (!category) throw new BadRequestException({ title: 'Unknown category.', errors: [{ path: `lines.${i}.categoryId`, message: 'Choose a category.' }] });
      if (category.ctg_name === 'Other' && !l.description.trim()) {
        throw new BadRequestException({ title: 'Describe "Other" expenses.', errors: [{ path: `lines.${i}.description`, message: 'Description required.' }] });
      }
    });

    const total = round2(req.lines.reduce((s, l) => s + l.amount, 0));
    const rate = needsRate ? req.conversionRate : null;
    await this.expenses.replaceLines(id, req.lines.map((l) => ({
      exd_Date: fromIso(l.date),
      exh_ExpenseType: String(l.categoryId),
      exh_Remiburse: l.paidBy === 'self' ? 'Self' : 'Company',
      exh_Amount: l.amount,
      exd_Description: l.description.trim(),
    })));
    const updated = await this.expenses.updateHeader(id, {
      exh_Description: req.description,
      exh_Currency: req.currency,
      exh_ConversionRate: rate,
      exh_TotalAmount: total,
      exh_ConvertedAmount: round2(rate ? total / rate : total),
      exh_StatusDate: new Date(),
    });
    return this.toReport(updated, user.usr_ID);
  }

  async submit(user: UserMaster, id: number): Promise<ExpenseReport> {
    const h = await this.owned(user, id);
    const status = statusFromCode(h.exh_Status);
    if (!isEditableStatus(status)) throw new ConflictException('This report has already been submitted.');
    if (!(await this.expenses.findLines(id)).length) throw new BadRequestException('Add at least one line before you submit.');
    const routeRow = await this.projects.findRoute(h.exh_ProjectID, RouteType.Expense);
    const route = routeOfApproval(routeRow);
    if (!route.length) throw new BadRequestException('This project has no expense approver. Contact your admin.');
    const slots = toSlots(route);
    const now = new Date();
    const updated = await this.expenses.updateHeader(id, {
      exh_Status: StatusCode.Submitted,
      exh_StatusDate: now,
      exh_SubmittedDate: now,
      exh_resubmittedDate: h.exh_SubmittedDate ? now : h.exh_resubmittedDate, // after a rejection or a recall
      exh_RouteID: routeRow!.rta_RouteId,
      exh_NextApproval: route[0]!,
      exh_Route1: slots[0],
      exh_Route2: slots[1],
      exh_Route3: slots[2],
      exh_Route4: slots[3],
      exh_Route5: slots[4],
    });
    await this.workflow.log('E', id, routeRow!.rta_RouteId, h.exh_Status, StatusCode.Submitted, null);
    return this.toReport(updated, user.usr_ID);
  }

  /** NF-11: back to draft while the first approver hasn't acted (status 20). */
  async recall(user: UserMaster, id: number): Promise<ExpenseReport> {
    const h = await this.owned(user, id);
    if (h.exh_Status !== StatusCode.Submitted) throw new ConflictException(recallRefusal(statusFromCode(h.exh_Status)));
    const updated = await this.expenses.updateHeader(id, {
      exh_Status: StatusCode.New,
      exh_NextApproval: null,
      exh_StatusDate: new Date(),
    });
    await this.workflow.log('E', id, h.exh_RouteID, h.exh_Status, StatusCode.New, null);
    return this.toReport(updated, user.usr_ID);
  }

  async remove(user: UserMaster, id: number): Promise<void> {
    const h = await this.owned(user, id);
    if (h.exh_Status !== StatusCode.New || h.exh_SubmittedDate) {
      throw new ConflictException('Only drafts that were never submitted can be deleted.');
    }
    await this.receipts.removeAll(id);
    await this.expenses.deleteHeader(id);
  }

  async lines(expenseId: number): Promise<ExpenseLine[]> {
    const categories = new Map((await this.reference.findCategories()).map((c) => [String(c.ctg_id), c.ctg_name]));
    const rows = await this.expenses.findLines(expenseId);
    return rows
      .sort((a, b) => a.exd_Date.getTime() - b.exd_Date.getTime())
      .map((l) => ({
        date: isoOf(l.exd_Date),
        categoryId: Number(l.exh_ExpenseType),
        categoryName: categories.get(l.exh_ExpenseType?.trim() ?? '') ?? 'Unknown',
        paidBy: l.exh_Remiburse?.trim().toLowerCase().startsWith('c') ? ('company' as const) : ('self' as const),
        amount: round2(l.exh_Amount ?? 0),
        description: l.exd_Description ?? '',
      }));
  }

  async context(h: ExpenseHeader, resourceId: string) {
    const project = await this.projects.findProject(h.exh_ProjectID);
    const customer = project && (await this.projects.findCustomer(project.proj_customerid));
    const [assignment] = await this.projects.findAssignments({ resourceId, projectId: h.exh_ProjectID });
    return {
      projectName: project?.proj_name ?? 'Unknown project',
      customerName: customer?.cust_Name ?? '',
      expenseCurrency: assignment?.res_ExpenseCurr?.trim() || 'USD',
    };
  }

  async toReport(h: ExpenseHeader, resourceId: string): Promise<ExpenseReport> {
    const names = await this.workflow.names();
    const { projectName, customerName, expenseCurrency } = await this.context(h, resourceId);
    const lines = await this.lines(h.exh_ID);
    const status = statusFromCode(h.exh_Status);
    const submitted = status !== 'draft' && status !== 'notStarted';
    const route = submitted ? expenseRoute(h) : routeOfApproval(await this.projects.findRoute(h.exh_ProjectID, RouteType.Expense));
    const total = round2(lines.reduce((s, l) => s + l.amount, 0));
    const rate = h.exh_ConversionRate;
    const editable = isEditableStatus(status);
    return {
      id: h.exh_ID,
      projectId: h.exh_ProjectID,
      projectName,
      customerName,
      weekStart: isoOf(h.exh_FromDate),
      weekEnd: weekEndOf(isoOf(h.exh_FromDate)),
      description: h.exh_Description,
      currency: h.exh_Currency?.trim() ?? expenseCurrency,
      expenseCurrency,
      conversionRate: rate,
      total,
      convertedTotal: round2(rate ? total / rate : total),
      reimbursable: round2(lines.filter((l) => l.paidBy === 'self').reduce((s, l) => s + l.amount, 0)),
      status: this.workflow.statusInfo(h.exh_Status, route, h.exh_NextApproval, h.exh_paid, names),
      rejectComments: status === 'rejected' ? h.exh_RejectComments : null,
      externalLink: h.exh_googledrivelink?.trim() || null,
      receipts: await this.receipts.list(h.exh_ID),
      canEditReceipts: editable,
      receiptReader: this.receipts.reader.available,
      lines,
      route: this.workflow.people(route, names),
      timeline: submitted ? await this.workflow.timeline('E', h.exh_ID, h.exh_Status, route, h.exh_SubmittedDate, names) : [],
      allowedActions: editable
        ? ['save', 'submit', ...(h.exh_Status === StatusCode.New && !h.exh_SubmittedDate ? (['delete'] as const) : [])]
        : h.exh_Status === StatusCode.Submitted
          ? ['recall']
          : [],
    };
  }

  private async owned(user: UserMaster, id: number): Promise<ExpenseHeader> {
    const h = await this.expenses.findHeaderById(id);
    if (!h) throw new NotFoundException('Expense report not found.');
    if (h.exh_ResourceID.trim() !== user.usr_ID) throw new ForbiddenException('This report belongs to someone else.');
    return h;
  }
}
