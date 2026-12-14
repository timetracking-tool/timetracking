import { Module } from '@nestjs/common';
import { ApprovalsModule } from '../approvals/approvals.module';
import { AdminAssignmentsService } from './admin-assignments.service';
import { AdminAssignmentsController, AdminProjectsController, AdminUsersController } from './admin-crud.controllers';
import { AdminProjectsService } from './admin-projects.service';
import { AdminUsersService } from './admin-users.service';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';

@Module({
  imports: [ApprovalsModule],
  controllers: [AdminController, AdminUsersController, AdminAssignmentsController, AdminProjectsController],
  providers: [AdminService, AdminUsersService, AdminProjectsService, AdminAssignmentsService],
})
export class AdminModule {}
