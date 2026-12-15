import { BadRequestException, Injectable } from '@nestjs/common';
import type { Capability, Me, Preferences } from '@timetrax/shared';
import { ExpensesRepository, ProjectsRepository, TimesheetsRepository, UsersRepository } from '../../db/repositories';
import type { UserMaster } from '../../db/tables';

const DEFAULT_PREFERENCES: Preferences = { hoursFormat: 'decimal', theme: 'light', density: 'comfortable', landing: 'home' };

@Injectable()
export class MeService {
  /** Preferences need a new per-user settings table (additive); kept in memory until then. */
  private readonly preferences = new Map<string, Preferences>();
  /** Pinned projects, in pin order; same storage note as preferences. */
  private readonly favourites = new Map<string, number[]>();

  constructor(
    private readonly users: UsersRepository,
    private readonly timesheets: TimesheetsRepository,
    private readonly expenses: ExpensesRepository,
    private readonly projects: ProjectsRepository,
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
      favouriteProjects: this.favourites.get(user.usr_ID) ?? [],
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

  /** Pin a project the person is assigned to. Returns the pinned list. */
  async pinProject(userId: string, projectId: number): Promise<number[]> {
    const assigned = await this.projects.findAssignments({ resourceId: userId, projectId });
    if (!assigned.length) throw new BadRequestException("You're not assigned to that project.");
    const list = this.favourites.get(userId) ?? [];
    if (!list.includes(projectId)) this.favourites.set(userId, [...list, projectId]);
    return this.favourites.get(userId) ?? [];
  }

  unpinProject(userId: string, projectId: number): number[] {
    const list = (this.favourites.get(userId) ?? []).filter((id) => id !== projectId);
    this.favourites.set(userId, list);
    return list;
  }
}
