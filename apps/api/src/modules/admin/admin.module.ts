import { Module } from '@nestjs/common';
import { ApprovalsModule } from '../approvals/approvals.module';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';

@Module({ imports: [ApprovalsModule], controllers: [AdminController], providers: [AdminService] })
export class AdminModule {}
