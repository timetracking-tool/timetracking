import { Injectable } from '@nestjs/common';
import type { Capability } from '@timetrax/shared';
import { ExpensesRepository, ProjectsRepository, TimesheetsRepository } from '../../db/repositories';
import type { UserMaster } from '../../db/tables';

@Injectable()
export class AccessService {
  constructor(
    private readonly projects: ProjectsRepository,
    private readonly timesheets: TimesheetsRepository,
    private readonly expenses: ExpensesRepository,
  ) {}

  /** Capabilities come from the DB, never from page state (frontend-design §2). */
  async capabilitiesOf(user: UserMaster): Promise<Capability[]> {
    const caps: Capability[] = ['resource'];
    if (await this.isApprover(user.usr_ID)) caps.push('approver');
    if (user.usr_SRLeadFlag?.trim() === 'Y') caps.push('srLead');
    if (user.usr_Type === 'Administrator') caps.push('admin');
    return caps;
  }

  private async isApprover(userId: string): Promise<boolean> {
    const routes = await this.projects.findRoutes();
    const onRoute = routes.some((r) =>
      [r.rta_Route1, r.rta_Route2, r.rta_Route3, r.rta_Route4, r.rta_Route5].some((a) => a?.trim() === userId),
    );
    if (onRoute) return true;
    const [ts, ex] = await Promise.all([
      this.timesheets.findHeaders({ nextApproval: userId }),
      this.expenses.findHeaders({ nextApproval: userId }),
    ]);
    return ts.length > 0 || ex.length > 0;
  }
}
