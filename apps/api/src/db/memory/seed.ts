import { addDays } from '@timetrax/shared';
import type { Database } from '../tables';
import { addReferenceData, CellSeed, createWriters, emptyTables, Tables } from './seed-writers';

/**
 * Synthetic seed data: no real people, customers, rates or amounts.
 * Weeks are relative to the current week so the demo always has a live week,
 * an overdue week, items waiting for approval and some history.
 */

export function seed(now: Date): Tables {
  const t = emptyTables();

  addReferenceData(t);
  const { thisWeek, week, d, route, timesheet, expense } = createWriters(t, now);

  // Users
  const user = (
    id: string,
    name: string,
    type: 'Resource' | 'Administrator',
    extra: Partial<Database['UserMaster']> = {},
  ) =>
    t.UserMaster.push({
      usr_ID: id,
      usr_Password: '',
      usr_Name: name,
      // Fictional people; addresses on the reserved example.com domain.
      usr_Email: `${name.toLowerCase().replace(' ', '.')}@example.com`,
      usr_Type: type,
      usr_Status: 'Active',
      usr_datecreated: d('2020-01-06'),
      usr_Phone: null,
      usr_EmpCont: 'Employee',
      usr_InactiveDate: null,
      usr_Cost: null,
      usr_SubstituteUser: null,
      usr_ContractingCompany: '',
      usr_SRLeadFlag: 'N',
      usr_empStartDate: d('2020-01-06'),
      usr_Country: 'US',
      usr_MgrId: 'apprA',
      usr_COEManagerID: null,
      ...extra,
    });
  user('res01', 'John Doe', 'Resource');
  user('res02', 'Jane Doe', 'Resource');
  user('res03', 'Richard Roe', 'Resource', { usr_EmpCont: 'Contractor', usr_ContractingCompany: 'Vendor Co' });
  user('res04', 'Mary Major', 'Resource', { usr_MgrId: 'apprB' });
  user('apprA', 'Joe Bloggs', 'Resource', { usr_SRLeadFlag: 'Y', usr_MgrId: null });
  user('apprB', 'Jane Roe', 'Resource', { usr_MgrId: null });
  user('apprC', 'Joe Public', 'Resource', { usr_MgrId: null });
  user('apprD', 'Fred Nurk', 'Administrator', {
    usr_Status: 'Inactive',
    usr_InactiveDate: d(week(-8)),
    usr_MgrId: null,
  });
  user('admin1', 'Erika Mustermann', 'Administrator', { usr_MgrId: null });

  // Customers
  const customers = ['Acme Water', 'Globex Health', 'Initech', 'Hooli Labs', 'Internal'];
  customers.forEach((name, i) =>
    t.CustomerMaster.push({
      cust_Id: i + 1,
      cust_Name: name,
      cust_Status: 'Active',
      cust_City: null,
      cust_State: null,
      cust_Country: 'US',
      cust_CreatedDate: d('2019-01-07'),
      cust_BillToCustomer: null,
    }),
  );

  // Projects, tasks and routes
  const project = (
    id: number,
    customerId: number,
    name: string,
    opts: { expense?: boolean; status?: boolean; active?: boolean; manager?: string; end?: string | null },
    tasks: string[],
  ) => {
    t.ProjectMaster.push({
      proj_id: id,
      proj_customerid: customerId,
      proj_name: name,
      proj_description: null,
      proj_status: opts.active === false ? 'Inactive' : 'Active',
      proj_startdate: d('2025-01-06'),
      proj_endDate: opts.end ? d(opts.end) : null,
      proj_StartDay: 'MON',
      proj_EndDay: 'SUN',
      proj_Expense: opts.expense ? 'Yes' : 'No',
      proj_WeeklyStatusReporting: opts.status ? 'Yes' : 'No',
      proj_Manager: opts.manager ?? null,
      proj_DueTime: '10:00',
      proj_reminderday: 'MON',
      proj_reminderduetime: '09:00',
      proj_SmartsheetProjectId: '',
    });
    [...tasks, 'Holiday', 'Vacation'].forEach((taskName, i) =>
      t.ProjectTasks.push({
        task_id: id * 10 + i + 1,
        task_projectid: id,
        task_name: taskName,
        task_description: null,
        task_displayOrder: i + 1,
      }),
    );
  };
  project(101, 1, 'ERP integration', { expense: true, status: true, manager: 'apprA' }, ['Integration build', 'Testing']);
  project(102, 2, 'Phase 2', { expense: true, manager: 'apprB' }, ['Design workshops', 'Requirements']);
  project(103, 3, 'Support retainer', {}, ['Support tickets']);
  project(104, 4, 'Mobile app', { end: addDays(thisWeek, 25) }, ['UI build', 'API integration', 'Code review']);
  project(105, 5, 'Meetings and training', {}, ['Meetings / Scrum', 'Training']);
  project(106, 3, 'Data migration', {}, ['Mapping', 'Load runs']);
  project(107, 2, 'Phase 1', { active: false, end: '2025-06-30' }, ['Discovery']);

  route(101, 'T', ['apprA', 'apprB']);
  route(101, 'E', ['apprA']);
  route(102, 'T', ['apprB']);
  route(102, 'E', ['apprB']);
  route(103, 'T', ['apprA']);
  route(104, 'T', ['apprC', 'apprD']);
  route(105, 'T', ['apprC']);
  route(107, 'T', ['apprB']);

  // Assignments
  const assign = (resourceId: string, projectId: number, to: string | null = null) =>
    t.ProjectResources.push({
      res_ResourceId: resourceId,
      res_ProjectId: projectId,
      res_FromDate: d('2025-01-06'),
      res_ToDate: to ? d(to) : null,
      res_DefaultBillingRate: 0,
      res_Cost: 0,
      res_ExpenseCurr: 'USD',
      res_BillHourCurr: 'USD',
    });
  assign('res01', 101);
  assign('res01', 102);
  assign('res01', 103);
  assign('res01', 104, addDays(thisWeek, 11));
  assign('res01', 105);
  assign('res02', 101);
  assign('res02', 105);
  assign('res02', 106, addDays(thisWeek, 6));
  assign('res03', 102);
  assign('res03', 105);
  assign('apprA', 105);
  assign('apprA', 103);
  assign('apprB', 105);


  // A full Mon–Fri week on one task, with descriptions.
  const fullWeek = (task: string, perDay: number, desc: string[]): CellSeed[] =>
    [0, 1, 2, 3, 4].map((day) => [task, day, perDay, 0, desc[day % desc.length]] as CellSeed);
  const internalWeek: CellSeed[] = [0, 1, 2, 3].map((day) => ['Meetings / Scrum', day, 0, 2, undefined, 'Stand-up and sprint planning']);

  // John Doe (res01): current week (draft, Monday only so far)
  timesheet('res01', 101, 0, 10, [
    ['Integration build', 0, 6, 0, 'Mapped invoice fields for the sync job'],
    ['Testing', 0, 0, 0.5, '', 'Test environment down; waited for a restore'],
  ]);
  timesheet('res01', 105, 0, 10, [['Meetings / Scrum', 0, 0, 1, undefined, 'Sprint planning']]);

  // Last week: Acme submitted, Internal approved, Globex still draft (overdue)
  timesheet('res01', 101, -1, 20, [
    ...fullWeek('Integration build', 6, ['Built the invoice sync job', 'Error handling for the sync job', 'Code review fixes', '', 'Deployed to test']),
    ['Testing', 1, 2, 0, 'Regression run for release 3'],
  ], { next: 'apprA' });
  timesheet('res01', 105, -1, 90, internalWeek, { log: [[null, 10, 20], ['apprC', 20, 90]] });
  timesheet('res01', 102, -1, 10, [
    ['Design workshops', 3, 3, 0, 'Workshop on intake forms'],
    ['Requirements', 4, 3, 0, ''],
  ]);

  // Two weeks ago: Acme rejected
  timesheet('res01', 101, -2, 15, fullWeek('Integration build', 8, ['Sync job design', 'Sync job build', 'Sync job build', 'Testing and build', 'Release prep']), {
    reject: 'Split Thursday between build and testing, please.',
    log: [[null, 10, 20], ['apprA', 20, 15]],
  });
  timesheet('res01', 105, -2, 90, internalWeek, { log: [[null, 10, 20], ['apprC', 20, 90]] });

  // Older weeks: approved (some paid), one still in approval at step 2
  timesheet('res01', 101, -3, 90, fullWeek('Integration build', 7, ['Interface specs', 'Build', 'Build', 'Build', 'Demo prep']), {
    paid: true,
    log: [[null, 10, 20], ['apprA', 20, 30], ['apprB', 30, 90]],
  });
  timesheet('res01', 102, -3, 90, [['Design workshops', 2, 4, 0, 'Kick-off workshop']], { log: [[null, 10, 20], ['apprB', 20, 90]] });
  timesheet('res01', 105, -3, 90, internalWeek, { log: [[null, 10, 20], ['apprC', 20, 90]] });
  timesheet('res01', 101, -4, 30, fullWeek('Integration build', 8, ['Build', 'Build', 'Build', 'Build', 'Build']), {
    next: 'apprB',
    log: [[null, 10, 20], ['apprA', 20, 30]],
  });
  timesheet('res01', 103, -4, 90, [['Support tickets', 4, 2, 0, 'Ticket triage']], { log: [[null, 10, 20], ['apprA', 20, 90]] });
  timesheet('res01', 101, -5, 90, fullWeek('Integration build', 8, ['Build']), { paid: true, log: [[null, 10, 20], ['apprA', 20, 30], ['apprB', 30, 90]] });
  timesheet('res01', 101, -6, 90, [...fullWeek('Integration build', 8, ['Build']).slice(0, 4), ['Holiday', 4, 0, 8]], {
    paid: true,
    log: [[null, 10, 20], ['apprA', 20, 30], ['apprB', 30, 90]],
  });

  // Other people's weeks waiting for approvers
  timesheet('res02', 101, -1, 20, fullWeek('Integration build', 8, ['Data mapping']), { next: 'apprA' });
  timesheet('res02', 101, -2, 20, [...fullWeek('Integration build', 8, ['Data mapping']), ['Testing', 5, 4, 0, 'Weekend cut-over rehearsal']], { next: 'apprA' });
  timesheet('res02', 101, -16, 20, fullWeek('Testing', 8, ['UAT support']), { next: 'apprA' });
  timesheet('res03', 102, -1, 20, fullWeek('Requirements', 8, ['Requirements interviews']), { next: 'apprB' });
  timesheet('apprA', 103, -1, 20, [['Support tickets', 2, 3, 0, 'Escalation call']], { next: 'apprA' });



  expense('res01', 101, 0, 10, 'Site visit, Dec', 'USD', null, [[0, 'Hotel', 'Self', 180]]);
  expense('res01', 101, -1, 20, 'Customer workshop travel', 'EUR', 0.92, [
    [1, 'Air ticket', 'Company', 129.47],
    [1, 'Food - Dinner', 'Self', 38],
    [2, 'Car rental', 'Self', 245.03],
  ], { next: 'apprA', log: [[null, 10, 20]] });
  expense('res01', 101, -2, 15, 'Go-live support travel', 'USD', null, [
    [2, 'Hotel', 'Self', 210],
    [3, 'Food - Lunch', 'Self', 18.5],
  ], { reject: 'Attach the hotel invoice, please.', log: [[null, 10, 20], ['apprA', 20, 15]] });
  expense('res01', 102, -3, 90, 'Kick-off workshop', 'USD', null, [
    [2, 'Mileage', 'Self', 64.4],
    [2, 'Food - Lunch', 'Self', 22],
  ], { log: [[null, 10, 20], ['apprB', 20, 90]] });
  expense('res02', 101, -1, 20, 'Data centre visit', 'USD', null, [
    [2, 'Car rental', 'Self', 96],
    [2, 'Other', 'Self', 12, 'Parking'],
  ], { next: 'apprA', log: [[null, 10, 20]] });

  // Status reports (Acme requires weekly reports)
  t.StatusReport.push({
    SR_ID: 1,
    SR_ProjectID: 101,
    SR_ResourceId: 'res01',
    SR_StartWeekDate: d(week(-1)),
    SR_EndWeekDate: d(addDays(week(-1), 6)),
    SR_WorkCompletedLastWeek: '- Built the invoice sync job\n- Regression run for release 3',
    SR_WorkPlannedNextWeek: '- Finish mapping for GL\n- Start UAT scripts',
    SR_Issues: 'Test environment was down on Monday.',
    SR_ProjectNotes: '',
  });

  return t;
}

