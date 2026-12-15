import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import {
  createExpenseReport,
  CreateExpenseReport,
  saveExpenseReport,
  SaveExpenseReport,
  timesheetFilter,
  TimesheetFilter,
} from '@timetrax/shared';
import { CurrentUser } from '../../common/auth/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import type { UserMaster } from '../../db/tables';
import { ExpensesService } from './expenses.service';

@Controller('expense-reports')
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get()
  list(
    @CurrentUser() user: UserMaster,
    @Query('status', new ZodValidationPipe(timesheetFilter.default('all'))) status: TimesheetFilter,
  ) {
    return this.expenses.list(user, status);
  }

  @Post()
  create(@CurrentUser() user: UserMaster, @Body(new ZodValidationPipe(createExpenseReport)) body: CreateExpenseReport) {
    return this.expenses.create(user, body);
  }

  @Get(':id')
  get(@CurrentUser() user: UserMaster, @Param('id', ParseIntPipe) id: number) {
    return this.expenses.get(user, id);
  }

  @Put(':id')
  save(
    @CurrentUser() user: UserMaster,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(saveExpenseReport)) body: SaveExpenseReport,
  ) {
    return this.expenses.save(user, id, body);
  }

  @Post(':id/submit')
  submit(@CurrentUser() user: UserMaster, @Param('id', ParseIntPipe) id: number) {
    return this.expenses.submit(user, id);
  }

  @Post(':id/recall')
  recall(@CurrentUser() user: UserMaster, @Param('id', ParseIntPipe) id: number) {
    return this.expenses.recall(user, id);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: UserMaster, @Param('id', ParseIntPipe) id: number) {
    return this.expenses.remove(user, id);
  }
}
