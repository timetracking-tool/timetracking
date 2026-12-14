import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CreateUser, Employment, SaveUser, UserDetail, UserType } from '@timetrax/shared';
import { fromIso, isoOrNull } from '../../common/dates';
import { ProjectsRepository, UsersRepository } from '../../db/repositories';
import { RouteType, UserMaster } from '../../db/tables';
import { routeOfApproval } from '../workflow/workflow.service';
import { AdminAssignmentsService } from './admin-assignments.service';

/** I3: users are created and edited here; never deleted (history points at usr_ID). */
@Injectable()
export class AdminUsersService {
  constructor(
    private readonly users: UsersRepository,
    private readonly projects: ProjectsRepository,
    private readonly assignments: AdminAssignmentsService,
  ) {}

  async get(id: string): Promise<UserDetail> {
    const u = await this.users.findById(id);
    if (!u) throw new NotFoundException('User not found.');
    const routes = (await this.projects.findRoutes()).filter((r) => routeOfApproval(r).includes(u.usr_ID));
    const onRoutes = await Promise.all(
      routes.map(async (r) => {
        const p = await this.projects.findProject(r.rta_ProjectId);
        const c = p && (await this.projects.findCustomer(p.proj_customerid));
        return {
          projectId: r.rta_ProjectId,
          projectName: p?.proj_name ?? '',
          customerName: c?.cust_Name ?? '',
          docType: r.rta_ApprovalType === RouteType.Expense ? ('expense' as const) : ('timesheet' as const),
        };
      }),
    );
    const employment = u.usr_EmpCont?.trim();
    return {
      userId: u.usr_ID,
      name: u.usr_Name,
      email: u.usr_Email,
      phone: u.usr_Phone,
      country: u.usr_Country?.trim() || null,
      type: (u.usr_Type === 'Administrator' ? 'Administrator' : 'Resource') as UserType,
      active: u.usr_Status === 'Active',
      inactiveDate: isoOrNull(u.usr_InactiveDate),
      srLead: u.usr_SRLeadFlag?.trim() === 'Y',
      employment: employment === 'Employee' || employment === 'Contractor' ? (employment as Employment) : null,
      startDate: isoOrNull(u.usr_empStartDate),
      contractingCompany: u.usr_ContractingCompany,
      managerId: u.usr_MgrId?.trim() || null,
      substituteId: u.usr_SubstituteUser?.trim() || null,
      assignments: await this.assignments.list({ resourceId: u.usr_ID }),
      routes: onRoutes,
    };
  }

  async create(req: CreateUser): Promise<UserDetail> {
    const all = await this.users.findAll();
    if (all.some((u) => u.usr_ID.toLowerCase() === req.userId.toLowerCase())) {
      throw new ConflictException(`The user id "${req.userId}" is taken.`);
    }
    await this.validate(req, all);
    await this.users.insert({
      usr_ID: req.userId,
      usr_Password: '', // sign-in is SSO; legacy passwords are never set here
      usr_Status: 'Active',
      usr_datecreated: new Date(),
      usr_InactiveDate: null,
      usr_Cost: null,
      usr_COEManagerID: null,
      ...this.columns(req),
    });
    return this.get(req.userId);
  }

  async update(id: string, req: SaveUser): Promise<UserDetail> {
    if (!(await this.users.findById(id))) throw new NotFoundException('User not found.');
    await this.validate(req, await this.users.findAll(), id);
    await this.users.update(id, this.columns(req));
    return this.get(id);
  }

  private columns(req: SaveUser): Omit<UserMaster, 'usr_ID' | 'usr_Password' | 'usr_Status' | 'usr_datecreated' | 'usr_InactiveDate' | 'usr_Cost' | 'usr_COEManagerID'> {
    return {
      usr_Name: req.name,
      usr_Email: req.email,
      usr_Phone: req.phone,
      usr_Country: req.country?.toUpperCase() ?? null,
      usr_Type: req.type,
      usr_SRLeadFlag: req.srLead ? 'Y' : 'N',
      usr_EmpCont: req.employment,
      usr_empStartDate: req.startDate ? fromIso(req.startDate) : null,
      usr_ContractingCompany: req.contractingCompany,
      usr_MgrId: req.managerId,
      usr_SubstituteUser: req.substituteId,
    };
  }

  private async validate(req: SaveUser, all: UserMaster[], selfId?: string) {
    for (const [field, id] of [['Line manager', req.managerId], ['Substitute', req.substituteId]] as const) {
      if (!id) continue;
      if (id === selfId) throw new BadRequestException(`${field} can't be the user themselves.`);
      if (!all.some((u) => u.usr_ID === id)) throw new BadRequestException(`${field} "${id}" doesn't exist.`);
    }
    const email = req.email?.toLowerCase();
    const clash = email && all.find((u) => u.usr_ID !== selfId && u.usr_Email?.toLowerCase() === email);
    if (clash) throw new ConflictException(`${clash.usr_Name} already uses ${req.email}.`);
  }
}
