import { BadRequestException, Body, Controller, Get, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import {
  isValidWeekStart,
  saveWeekRequest,
  SaveWeekRequest,
  submitRequest,
  SubmitRequest,
  timesheetFilter,
  TimesheetFilter,
} from '@timetrax/shared';
import { CurrentUser } from '../../common/auth/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import type { UserMaster } from '../../db/tables';
import { TimeService } from './time.service';

function weekParam(weekStart: string): string {
  if (!isValidWeekStart(weekStart)) throw new BadRequestException('Use the Monday of the week, e.g. 2026-12-07.');
  return weekStart;
}

@Controller()
export class TimeController {
  constructor(private readonly time: TimeService) {}

  @Get('weeks/:weekStart')
  week(@CurrentUser() user: UserMaster, @Param('weekStart') weekStart: string) {
    return this.time.week(user, weekParam(weekStart));
  }

  @Put('weeks/:weekStart/timesheets')
  save(
    @CurrentUser() user: UserMaster,
    @Param('weekStart') weekStart: string,
    @Body(new ZodValidationPipe(saveWeekRequest)) body: SaveWeekRequest,
  ) {
    return this.time.save(user, weekParam(weekStart), body);
  }

  @Get('weeks/:weekStart/timesheets/:projectId')
  detail(
    @CurrentUser() user: UserMaster,
    @Param('weekStart') weekStart: string,
    @Param('projectId', ParseIntPipe) projectId: number,
  ) {
    return this.time.detail(user, weekParam(weekStart), projectId);
  }

  @Post('timesheets/submit')
  submit(@CurrentUser() user: UserMaster, @Body(new ZodValidationPipe(submitRequest)) body: SubmitRequest) {
    weekParam(body.weekStart);
    return this.time.submit(user, body);
  }

  @Post('timesheets/:id/recall')
  recall(@CurrentUser() user: UserMaster, @Param('id', ParseIntPipe) id: number) {
    return this.time.recall(user, id);
  }

  @Get('timesheets')
  list(
    @CurrentUser() user: UserMaster,
    @Query('status', new ZodValidationPipe(timesheetFilter.default('all'))) status: TimesheetFilter,
    @Query('project') project?: string,
  ) {
    return this.time.list(user, status, project ? Number(project) : undefined);
  }
}
