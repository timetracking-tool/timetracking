/** Query-key factory: one place to name and invalidate cached data. */
export const keys = {
  me: ['me'] as const,
  home: ['home'] as const,
  week: (weekStart: string) => ['week', weekStart] as const,
  timesheets: (status: string) => ['timesheets', status] as const,
  timesheetDetail: (weekStart: string, projectId: number) => ['timesheet', weekStart, projectId] as const,
  expenses: (status: string) => ['expenses', status] as const,
  expense: (id: number) => ['expense', id] as const,
  approvals: (tab: string, type?: string) => ['approvals', tab, type ?? 'all'] as const,
  review: (docType: string, id: number) => ['review', docType, id] as const,
  statusReports: ['statusReports'] as const,
  statusReport: (projectId: number, weekStart: string) => ['statusReport', projectId, weekStart] as const,
  myHours: (period: string) => ['myHours', period] as const,
  currencies: ['reference', 'currencies'] as const,
  categories: ['reference', 'categories'] as const,
  admin: {
    home: ['admin', 'home'] as const,
    users: ['admin', 'users'] as const,
    projects: ['admin', 'projects'] as const,
    categories: ['admin', 'categories'] as const,
    workItems: (status: string, type?: string) => ['admin', 'workItems', status, type ?? 'all'] as const,
  },
};
