import { Global, Module } from '@nestjs/common';
import { MemoryDb } from './memory/memory-db';
import {
  MemoryExpensesRepository,
  MemoryProjectsRepository,
  MemoryReceiptsRepository,
  MemoryReferenceRepository,
  MemoryRouteLogRepository,
  MemoryStatusReportsRepository,
  MemoryTimesheetsRepository,
  MemoryUsersRepository,
} from './memory/memory.repositories';
import {
  ExpensesRepository,
  ProjectsRepository,
  ReceiptsRepository,
  ReferenceRepository,
  RouteLogRepository,
  StatusReportsRepository,
  TimesheetsRepository,
  UsersRepository,
} from './repositories';

/** Binds the repository contracts. Swap these for SQL Server implementations when the DB is connected. */
@Global()
@Module({
  providers: [
    MemoryDb,
    { provide: UsersRepository, useClass: MemoryUsersRepository },
    { provide: ProjectsRepository, useClass: MemoryProjectsRepository },
    { provide: TimesheetsRepository, useClass: MemoryTimesheetsRepository },
    { provide: RouteLogRepository, useClass: MemoryRouteLogRepository },
    { provide: ExpensesRepository, useClass: MemoryExpensesRepository },
    { provide: ReceiptsRepository, useClass: MemoryReceiptsRepository },
    { provide: ReferenceRepository, useClass: MemoryReferenceRepository },
    { provide: StatusReportsRepository, useClass: MemoryStatusReportsRepository },
  ],
  exports: [
    UsersRepository,
    ProjectsRepository,
    TimesheetsRepository,
    RouteLogRepository,
    ExpensesRepository,
    ReceiptsRepository,
    ReferenceRepository,
    StatusReportsRepository,
  ],
})
export class DatabaseModule {}
