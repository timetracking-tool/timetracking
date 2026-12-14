import { Injectable } from '@nestjs/common';
import type { Capability, Me, Preferences } from '@timetrax/shared';
import { ExpensesRepository, TimesheetsRepository, UsersRepository } from '../../db/repositories';
import type { UserMaster } from '../../db/tables';

const DEFAULT_PREFERENCES: Preferences = { hoursFormat: 'decimal', theme: 'light', density: 'comfortable', landing: 'home' };

@Injectable()
export class MeService {
  /** Preferences need a new per-user settings table (additive); kept in memory until then. */
  private readonly preferences = new Map<string, Preferences>();

  constructor(
    private readonly users: UsersRepository,
    private readonly timesheets: TimesheetsRepository,
    private readonly expenses: ExpensesRepository,
  ) {}

  async me(user: UserMaster, capabilities: Capability[]): Promise<Me> {
    const manager = user.usr_MgrId ? await this.users.findById(user.usr_MgrId.trim()) : undefined;
    return {
      userId: user.usr_ID,
      name: user.usr_Name,
      email: user.usr_Email,
      type: user.usr_Type,
      manager: manager?.usr_Name ?? null,
      capabilities,
      pendingApprovals: await this.pendingApprovals(user.usr_ID),
      preferences: this.preferences.get(user.usr_ID) ?? DEFAULT_PREFERENCES,
    };
  }

  async pendingApprovals(userId: string): Promise<number> {
    const [ts, ex] = await Promise.all([
      this.timesheets.findHeaders({ nextApproval: userId }),
      this.expenses.findHeaders({ nextApproval: userId }),
    ]);
    const waiting = (code: number | null) => code != null && code >= 20 && code < 90;
    return ts.filter((h) => waiting(h.tsh_Status)).length + ex.filter((h) => waiting(h.exh_Status)).length;
  }

  savePreferences(userId: string, prefs: Preferences): Preferences {
    this.preferences.set(userId, prefs);
    return prefs;
  }
}
