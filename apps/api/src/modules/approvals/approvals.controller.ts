import { Body, Controller, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import {
  approvalTab,
  ApprovalTab,
  bulkApproveRequest,
  BulkApproveRequest,
  docType,
  DocType,
  rejectRequest,
  RejectRequest,
} from '@timetrax/shared';
import { CurrentUser } from '../../common/auth/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import type { UserMaster } from '../../db/tables';
import { ApprovalsService } from './approvals.service';

const docParam = new ZodValidationPipe(docType);

/** URL segment "timesheets" / "expenses" → doc type. */
const toDocType = (segment: string): DocType => docParam.transform(segment.replace(/s$/, ''));

@Controller('approvals')
export class ApprovalsController {
  constructor(private readonly approvals: ApprovalsService) {}

  @Get()
  inbox(
    @CurrentUser() user: UserMaster,
    @Query('tab', new ZodValidationPipe(approvalTab.default('pending'))) tab: ApprovalTab,
    @Query('type', new ZodValidationPipe(docType.optional())) type?: DocType,
  ) {
    return this.approvals.inbox(user, tab, type);
  }

  @Get('timesheets/:id')
  timesheet(@CurrentUser() user: UserMaster, @Param('id', ParseIntPipe) id: number) {
    return this.approvals.reviewTimesheet(user, id);
  }

  @Get('expenses/:id')
  expense(@CurrentUser() user: UserMaster, @Param('id', ParseIntPipe) id: number) {
    return this.approvals.reviewExpense(user, id);
  }

  @Post('timesheets/bulk-approve')
  bulkApprove(@CurrentUser() user: UserMaster, @Body(new ZodValidationPipe(bulkApproveRequest)) body: BulkApproveRequest) {
    return this.approvals.bulkApprove(user, body.timesheetIds);
  }

  @Post(':docs/:id/approve')
  approve(@CurrentUser() user: UserMaster, @Param('docs') docs: string, @Param('id', ParseIntPipe) id: number) {
    return this.approvals.approve(user, toDocType(docs), id);
  }

  @Post(':docs/:id/reject')
  reject(
    @CurrentUser() user: UserMaster,
    @Param('docs') docs: string,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(rejectRequest)) body: RejectRequest,
  ) {
    return this.approvals.reject(user, toDocType(docs), id, body.reason);
  }
}
