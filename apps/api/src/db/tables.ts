/**
 * Row types for the production tables the API uses, mirroring the production schema (db/table.sql, kept outside git)
 * (DB `Timetrax`, schema `dbo`). Names and column names must stay identical:
 * the SQL Server repositories will read and write these tables as they are.
 * Only the columns the API uses are listed; db/table.sql has the full definitions.
 *
 * Type mapping: datetime → Date, numeric/int/float → number, varchar/char → string.
 * char(n) columns come back space-padded from SQL Server; mappers trim them.
 */

export interface UserMaster {
  usr_ID: string;
  usr_Password: string; // never read or returned by the API
  usr_Name: string;
  usr_Email: string | null;
  usr_Type: string; // 'Resource' | 'Administrator'
  usr_Status: string; // 'Active'; inactive literal not determined
  usr_datecreated: Date | null;
  usr_Phone: string | null;
  usr_EmpCont: string | null; // 'Employee' | 'Contractor'
  usr_InactiveDate: Date | null;
  usr_Cost: number | null;
  usr_SubstituteUser: string | null;
  usr_ContractingCompany: string;
  usr_SRLeadFlag: string; // 'Y' | 'N'
  usr_empStartDate: Date | null;
  usr_Country: string | null;
  usr_MgrId: string | null;
  usr_COEManagerID: string | null;
}

export interface CustomerMaster {
  cust_Id: number;
  cust_Name: string;
  cust_Status: string;
  cust_City: string | null;
  cust_State: string | null;
  cust_Country: string | null;
  cust_CreatedDate: Date;
  cust_BillToCustomer: number | null;
}

export interface ProjectMaster {
  proj_id: number;
  proj_customerid: number;
  proj_name: string;
  proj_description: string | null;
  proj_status: string; // 'Active' | 'Inactive'
  proj_startdate: Date | null;
  proj_endDate: Date | null;
  proj_StartDay: string; // 'MON'
  proj_EndDay: string; // 'SUN'
  proj_Expense: string | null; // 'Yes' | 'No' (inferred)
  proj_WeeklyStatusReporting: string | null; // 'Yes' | 'No' (inferred)
  proj_Manager: string | null;
  proj_DueTime: string | null;
  proj_reminderday: string;
  proj_reminderduetime: string;
  proj_SmartsheetProjectId: string;
}

export interface ProjectResources {
  res_ResourceId: string;
  res_ProjectId: number;
  res_FromDate: Date | null;
  res_ToDate: Date | null;
  res_DefaultBillingRate: number;
  res_Cost: number;
  res_ExpenseCurr: string | null;
  res_BillHourCurr: string | null;
}

export interface ProjectTasks {
  task_id: number;
  task_projectid: number;
  task_name: string; // 'Holiday' and 'Vacation' are special rows
  task_description: string | null;
  task_displayOrder: number | null;
}

/** One row per project and document type; up to 5 ordered approver ids. */
export interface RouteApproval {
  rta_RouteId: number;
  rta_ProjectId: number;
  rta_ApprovalType: string; // 'T' timesheet, 'E' expense (inferred)
  rta_Route1: string | null;
  rta_Route2: string | null;
  rta_Route3: string | null;
  rta_Route4: string | null;
  rta_Route5: string | null;
}

export interface RouteLog {
  rtl_RouteId: string; // char(10) holding rta_RouteId
  rtl_RouteNo: number;
  rtl_Date: Date;
  rtl_ToStatus: number;
  rtl_FromStatus: number | null;
  rtl_ApproverId: string | null;
  rtl_ApprovalId: number; // tsh_ID or exh_ID (inferred)
  rtl_ApprovalType: string; // same codes as rta_ApprovalType
}

/** PK (tsh_ProjectID, tsh_ResourceID, tsh_StartWeekDate, tsh_EndWeekDate). */
export interface TimeSheetHeader {
  tsh_ID: number;
  tsh_ProjectID: number;
  tsh_ResourceID: string;
  tsh_StartWeekDate: Date;
  tsh_EndWeekDate: Date;
  tsh_DueDate: Date | null;
  tsh_TotalHrs: number;
  tsh_ApprovingRouteID: number | null;
  tsh_SubmittedDate: Date | null;
  tsh_Status: number;
  tsh_ApprovedBy: string | null;
  tsh_StatusDate: Date | null;
  tsh_NextApproval: string | null;
  tsh_ExpenseID: number | null;
  tsh_ExpenseFlag: string | null;
  tsh_Route1: string | null;
  tsh_Route2: string | null;
  tsh_Route3: string | null;
  tsh_Route4: string | null;
  tsh_Route5: string | null;
  tsh_RejectComments: string | null;
  tsh_Paid: string | null; // default 'N'
  tsh_TimeSheet_PaidDate: Date | null;
}

/** One row per task and day of a timesheet (tsd_ID = tsh_ID). */
export interface TimeSheetDetails {
  tsd_ID: number;
  tsd_LineNo: number;
  tsd_date: Date | null;
  tsd_taskID: number | null;
}

/** Hours and description per cell and type: B billable, N non-billable, M manager. */
export interface TimesheetHrsDescription {
  thd_ID: number;
  thd_Line: number; // = TimeSheetDetails.tsd_LineNo
  thd_Type: 'B' | 'N' | 'M';
  thd_Hours: number | null;
  thd_Description: string | null;
}

/** PK (exh_ProjectID, exh_ResourceID, exh_FromDate). */
export interface ExpenseHeader {
  exh_ID: number;
  exh_Description: string;
  exh_Currency: string | null;
  exh_ProjectID: number;
  exh_ResourceID: string;
  exh_FromDate: Date;
  exh_ToDate: Date | null;
  exh_DueDate: Date | null;
  exh_RouteID: number | null;
  exh_TotalAmount: number | null;
  exh_SubmittedDate: Date | null;
  exh_Status: number | null;
  exh_ApprovedBy: string | null;
  exh_StatusDate: Date | null;
  exh_NextApproval: string | null;
  exh_Route1: string | null;
  exh_Route2: string | null;
  exh_Route3: string | null;
  exh_Route4: string | null;
  exh_Route5: string | null;
  exh_RejectComments: string | null;
  exh_ConversionRate: number | null;
  exh_ConvertedAmount: number | null;
  exh_InvoiceNo: string;
  exh_paid: string;
  exh_approvedDate: Date | null;
  exh_rejectedDate: Date | null;
  exh_resubmittedDate: Date | null;
  exh_googledrivelink: string | null;
}

/** Heap with no line key: exd_ID is the header id. */
export interface ExpenseDetails {
  exd_ID: number;
  exd_Date: Date;
  exh_ExpenseType: string | null; // ExpenseCategories.ctg_id as text
  exh_Remiburse: string | null; // paid by; codes not determined, 'Self' / 'Company' used here
  exh_Amount: number | null;
  exd_Description: string | null;
}

/**
 * Receipt files for an expense report. Legacy columns as in db/table.sql;
 * ContentType, FileSize and Sha256 are added by db/migrations/001-expense-receipts.sql.
 * FileFullPath holds the storage key.
 */
export interface ExpenseReceipts {
  ReceiptId: number;
  CustomerId: number;
  ProjectId: number;
  ExpenseId: number; // = ExpenseHeader.exh_ID
  FileName: string | null;
  CreatedBy: string | null;
  CreatedDateTime: Date | null;
  FileFullPath: string | null;
  ContentType: string | null;
  FileSize: number | null;
  Sha256: string | null;
}

export interface ExpenseCategories {
  ctg_id: number;
  ctg_name: string;
  ctg_PaidBy: string | null; // 'S' self, else company (inferred)
  ctg_AccCode: string | null;
  ctg_group: string | null;
}

export interface CurrencyMaster {
  curr_Code: string;
  curr_Description: string | null;
  curr_BaseFlag: string | null;
}

/** PK (SR_ProjectID, SR_ResourceId, SR_StartWeekDate). */
export interface StatusReport {
  SR_ID: number;
  SR_ProjectID: number;
  SR_ResourceId: string;
  SR_StartWeekDate: Date;
  SR_EndWeekDate: Date | null;
  SR_Issues: string | null;
  SR_ProjectNotes: string | null;
  SR_WorkCompletedLastWeek: string | null;
  SR_WorkPlannedNextWeek: string | null;
}

export interface Database {
  UserMaster: UserMaster;
  CustomerMaster: CustomerMaster;
  ProjectMaster: ProjectMaster;
  ProjectResources: ProjectResources;
  ProjectTasks: ProjectTasks;
  RouteApproval: RouteApproval;
  RouteLog: RouteLog;
  TimeSheetHeader: TimeSheetHeader;
  TimeSheetDetails: TimeSheetDetails;
  TimesheetHrsDescription: TimesheetHrsDescription;
  ExpenseHeader: ExpenseHeader;
  ExpenseDetails: ExpenseDetails;
  ExpenseReceipts: ExpenseReceipts;
  ExpenseCategories: ExpenseCategories;
  CurrencyMaster: CurrencyMaster;
  StatusReport: StatusReport;
}

export const LEAVE_TASKS = ['Holiday', 'Vacation'];
export const RouteType = { Timesheet: 'T', Expense: 'E' } as const;
