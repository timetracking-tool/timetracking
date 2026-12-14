import { Module } from '@nestjs/common';
import { ExpensesModule } from '../expenses/expenses.module';
import { TimeModule } from '../time/time.module';
import { ApprovalsController } from './approvals.controller';
import { ApprovalsService } from './approvals.service';

@Module({ imports: [TimeModule, ExpensesModule], controllers: [ApprovalsController], providers: [ApprovalsService], exports: [ApprovalsService] })
export class ApprovalsModule {}
