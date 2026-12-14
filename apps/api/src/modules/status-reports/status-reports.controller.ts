import { BadRequestException, Body, Controller, Get, Param, ParseIntPipe, Put } from '@nestjs/common';
import { isValidWeekStart, statusReportBody, StatusReportBody } from '@timetrax/shared';
import { CurrentUser } from '../../common/auth/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import type { UserMaster } from '../../db/tables';
import { StatusReportsService } from './status-reports.service';

const week = (w: string) => {
  if (!isValidWeekStart(w)) throw new BadRequestException('Use the Monday of the week.');
  return w;
};

@Controller('status-reports')
export class StatusReportsController {
  constructor(private readonly reports: StatusReportsService) {}

  @Get()
  list(@CurrentUser() user: UserMaster) {
    return this.reports.list(user);
  }

  @Get(':projectId/:weekStart')
  get(@CurrentUser() user: UserMaster, @Param('projectId', ParseIntPipe) projectId: number, @Param('weekStart') weekStart: string) {
    return this.reports.get(user, projectId, week(weekStart));
  }

  @Put(':projectId/:weekStart')
  save(
    @CurrentUser() user: UserMaster,
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('weekStart') weekStart: string,
    @Body(new ZodValidationPipe(statusReportBody)) body: StatusReportBody,
  ) {
    return this.reports.save(user, projectId, week(weekStart), body);
  }
}
