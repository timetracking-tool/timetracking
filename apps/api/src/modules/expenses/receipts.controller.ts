import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Res, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { readReceiptsRequest, ReadReceiptsRequest, RECEIPT_MAX_FILES, RECEIPT_MAX_MB } from '@timetrax/shared';
import type { Response } from 'express';
import { CurrentUser } from '../../common/auth/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import type { UserMaster } from '../../db/tables';
import { ReceiptsService, UploadedFile } from './receipts.service';

/** Files are served with a sandbox CSP so a crafted upload can't run script on this origin. */
function send(res: Response, file: { data: Buffer; contentType: string; fileName?: string }) {
  res.set({
    'Content-Type': file.contentType,
    'Content-Length': String(file.data.length),
    'Content-Security-Policy': 'sandbox',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, max-age=300',
    ...(file.fileName && { 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(file.fileName)}` }),
  });
  res.end(file.data);
}

@Controller('expense-reports/:id/receipts')
export class ReceiptsController {
  constructor(private readonly receipts: ReceiptsService) {}

  @Post()
  // Multer's cap sits above the real limit so the service can name the file that is too large.
  @UseInterceptors(FilesInterceptor('files', RECEIPT_MAX_FILES, { limits: { fileSize: (RECEIPT_MAX_MB + 5) * 1024 * 1024 } }))
  upload(@CurrentUser() user: UserMaster, @Param('id', ParseIntPipe) id: number, @UploadedFiles() files: UploadedFile[] = []) {
    return this.receipts.upload(user, id, files);
  }

  @Post('read')
  @HttpCode(200)
  read(
    @CurrentUser() user: UserMaster,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(readReceiptsRequest)) body: ReadReceiptsRequest,
  ) {
    return this.receipts.read(user, id, body.receiptIds, body.lines);
  }

  @Get(':receiptId/file')
  async file(
    @CurrentUser() user: UserMaster,
    @Param('id', ParseIntPipe) id: number,
    @Param('receiptId', ParseIntPipe) receiptId: number,
    @Res() res: Response,
  ) {
    send(res, await this.receipts.file(user, id, receiptId));
  }

  @Get(':receiptId/preview')
  async preview(
    @CurrentUser() user: UserMaster,
    @Param('id', ParseIntPipe) id: number,
    @Param('receiptId', ParseIntPipe) receiptId: number,
    @Res() res: Response,
  ) {
    send(res, await this.receipts.preview(user, id, receiptId));
  }

  @Delete(':receiptId')
  @HttpCode(204)
  remove(@CurrentUser() user: UserMaster, @Param('id', ParseIntPipe) id: number, @Param('receiptId', ParseIntPipe) receiptId: number) {
    return this.receipts.remove(user, id, receiptId);
  }
}
