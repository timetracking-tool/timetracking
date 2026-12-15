import { Module } from '@nestjs/common';
import { DatabaseModule } from './db/database.module';
import { AdminModule } from './modules/admin/admin.module';
import { ApprovalsModule } from './modules/approvals/approvals.module';
import { AuthModule } from './modules/auth/auth.module';
import { ExpensesModule } from './modules/expenses/expenses.module';
import { HomeModule } from './modules/home/home.module';
import { MeModule } from './modules/me/me.module';
import { ReferenceModule } from './modules/reference/reference.module';
import { ReportsModule } from './modules/reports/reports.module';
import { StatusReportsModule } from './modules/status-reports/status-reports.module';
import { TimeModule } from './modules/time/time.module';
import { WorkflowModule } from './modules/workflow/workflow.module';
import { StorageModule } from './storage/storage.module';

@Module({
  imports: [
    DatabaseModule,
    StorageModule,
    WorkflowModule,
    AuthModule,
    MeModule,
    HomeModule,
    TimeModule,
    ExpensesModule,
    ApprovalsModule,
    StatusReportsModule,
    ReportsModule,
    ReferenceModule,
    AdminModule,
  ],
})
export class AppModule {}
