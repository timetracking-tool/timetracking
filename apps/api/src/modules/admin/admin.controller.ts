import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Put, Query } from '@nestjs/common';
import {
  docType,
  DocType,
  saveExpenseCategory,
  SaveExpenseCategory,
  userStatusChange,
  UserStatusChange,
  workItemStatus,
  WorkItemStatus,
} from '@timetrax/shared';
import { RequireCapability } from '../../common/auth/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AdminService } from './admin.service';

@RequireCapability('admin')
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('home')
  home() {
    return this.admin.home();
  }

  @Get('users')
  users() {
    return this.admin.listUsers();
  }

  @Patch('users/:id/status')
  setUserStatus(@Param('id') id: string, @Body(new ZodValidationPipe(userStatusChange)) body: UserStatusChange) {
    return this.admin.setUserStatus(id, body);
  }

  @Get('projects')
  projects() {
    return this.admin.listProjects();
  }

  @Get('work-items')
  workItems(
    @Query('status', new ZodValidationPipe(workItemStatus.default('pending'))) status: WorkItemStatus,
    @Query('type', new ZodValidationPipe(docType.optional())) type?: DocType,
  ) {
    return this.admin.workItems(status, type);
  }

  @Get('expense-categories')
  categories() {
    return this.admin.listCategories();
  }

  @Post('expense-categories')
  createCategory(@Body(new ZodValidationPipe(saveExpenseCategory)) body: SaveExpenseCategory) {
    return this.admin.createCategory(body);
  }

  @Put('expense-categories/:id')
  updateCategory(@Param('id', ParseIntPipe) id: number, @Body(new ZodValidationPipe(saveExpenseCategory)) body: SaveExpenseCategory) {
    return this.admin.updateCategory(id, body);
  }

  @Delete('expense-categories/:id')
  @HttpCode(204)
  deleteCategory(@Param('id', ParseIntPipe) id: number) {
    return this.admin.deleteCategory(id);
  }
}
