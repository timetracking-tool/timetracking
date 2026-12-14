import { Controller, Get, Query } from '@nestjs/common';
import { myHoursPeriod, MyHoursPeriod } from '@timetrax/shared';
import { CurrentUser } from '../../common/auth/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import type { UserMaster } from '../../db/tables';
import { ReportsService } from './reports.service';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('my-hours')
  myHours(
    @CurrentUser() user: UserMaster,
    @Query('period', new ZodValidationPipe(myHoursPeriod.default('4w'))) period: MyHoursPeriod,
  ) {
    return this.reports.myHours(user, period);
  }
}
