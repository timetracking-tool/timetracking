import Anthropic from '@anthropic-ai/sdk';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  ExpenseReceipt,
  isEditableStatus,
  ReadReceiptsResult,
  RECEIPT_MAX_FILES,
  RECEIPT_MAX_MB,
  ReceiptSuggestion,
  statusFromCode,
  weekDays,
} from '@timetrax/shared';
import { createHash, randomUUID } from 'node:crypto';
import { isoOf, round2 } from '../../common/dates';
import { ExpensesRepository, ProjectsRepository, ReceiptsRepository, ReferenceRepository, RouteLogRepository } from '../../db/repositories';
import type { ExpenseHeader, ExpenseReceipts, UserMaster } from '../../db/tables';
import { FileStorage } from '../../storage/file-storage';
import { compactRoute } from '../workflow/workflow.service';
import { cleanFileName, extensionOf, heicToJpeg, isHeic, ReceiptType, sniffReceiptType } from './receipt-files';
import { ReceiptDocument, ReceiptReader, ReceiptReaderError } from './receipt-reader';

/** Claude accepts images up to 5 MB. */
const READER_IMAGE_MAX = 5 * 1024 * 1024;

export interface UploadedFile {
  originalname: string;
  buffer: Buffer;
  size: number;
}

/** Receipt files on an expense report (legacy ExpenseReceipts) and the receipt reader. */
@Injectable()
export class ReceiptsService {
  private readonly logger = new Logger(ReceiptsService.name);

  constructor(
    private readonly expenses: ExpensesRepository,
    private readonly receipts: ReceiptsRepository,
    private readonly projects: ProjectsRepository,
    private readonly reference: ReferenceRepository,
    private readonly routeLog: RouteLogRepository,
    private readonly storage: FileStorage,
    readonly reader: ReceiptReader,
  ) {}

  async list(expenseId: number): Promise<ExpenseReceipt[]> {
    const rows = await this.receipts.findForExpense(expenseId);
    return rows.sort((a, b) => a.ReceiptId - b.ReceiptId).map(toDto);
  }

  async upload(user: UserMaster, expenseId: number, files: UploadedFile[]): Promise<ExpenseReceipt[]> {
    const h = await this.editable(user, expenseId);
    if (!files.length) throw new BadRequestException('Choose at least one file.');
    const existing = await this.receipts.findForExpense(expenseId);
    if (existing.length + files.length > RECEIPT_MAX_FILES) {
      throw new BadRequestException(`A report can have up to ${RECEIPT_MAX_FILES} receipts.`);
    }
    const hashes = new Set(existing.map((r) => r.Sha256));
    const checked = files.map((f) => {
      const type = sniffReceiptType(f.buffer);
      const name = type ? cleanFileName(f.originalname, type) : f.originalname;
      if (!type) throw new BadRequestException(`${name}: use PDF, JPG, PNG or HEIC.`);
      if (f.size > RECEIPT_MAX_MB * 1024 * 1024) throw new BadRequestException(`${name}: larger than ${RECEIPT_MAX_MB} MB.`);
      const sha = createHash('sha256').update(f.buffer).digest('hex');
      if (hashes.has(sha)) throw new ConflictException(`${name} is already attached.`);
      hashes.add(sha);
      return { file: f, type, name, sha };
    });

    const project = await this.projects.findProject(h.exh_ProjectID);
    for (const { file, type, name, sha } of checked) {
      const key = `receipts/${expenseId}/${randomUUID()}${extensionOf(type)}`;
      await this.storage.put(key, file.buffer);
      await this.receipts.insert({
        CustomerId: Number(project?.proj_customerid ?? 0),
        ProjectId: h.exh_ProjectID,
        ExpenseId: expenseId,
        FileName: name,
        CreatedBy: user.usr_ID,
        CreatedDateTime: new Date(),
        FileFullPath: key,
        ContentType: type,
        FileSize: file.size,
        Sha256: sha,
      });
    }
    return this.list(expenseId);
  }

  /** The original file, for the owner, the report's approvers and admins. */
  async file(user: UserMaster, expenseId: number, receiptId: number) {
    await this.viewable(user, expenseId);
    const row = await this.row(expenseId, receiptId);
    return { data: await this.content(row), contentType: row.ContentType ?? 'application/octet-stream', fileName: row.FileName ?? 'receipt' };
  }

  /** An image the browser can show: JPEG/PNG as stored, HEIC converted to JPEG. */
  async preview(user: UserMaster, expenseId: number, receiptId: number) {
    await this.viewable(user, expenseId);
    const row = await this.row(expenseId, receiptId);
    if (!toDto(row).previewable) throw new NotFoundException('No preview for this file.');
    const data = await this.content(row);
    if (!isHeic(row.ContentType)) return { data, contentType: row.ContentType! };
    return { data: await heicToJpeg(row.FileFullPath!, data), contentType: 'image/jpeg' };
  }

  async remove(user: UserMaster, expenseId: number, receiptId: number): Promise<void> {
    await this.editable(user, expenseId);
    const row = await this.row(expenseId, receiptId);
    await this.receipts.delete(row.ReceiptId);
    if (row.FileFullPath) await this.storage.delete(row.FileFullPath);
  }

  /** Used when a draft report is deleted. */
  async removeAll(expenseId: number): Promise<void> {
    for (const row of await this.receipts.findForExpense(expenseId)) {
      await this.receipts.delete(row.ReceiptId);
      if (row.FileFullPath) await this.storage.delete(row.FileFullPath);
    }
  }

  /** Proposes lines from the chosen receipts. Nothing is saved. */
  async read(user: UserMaster, expenseId: number, receiptIds: number[]): Promise<ReadReceiptsResult> {
    if (!this.reader.available) throw new ServiceUnavailableException('Receipt reading is not enabled.');
    const h = await this.editable(user, expenseId);
    const days = weekDays(isoOf(h.exh_FromDate));
    const currency = h.exh_Currency?.trim() || 'USD';
    const categoryRows = await this.reference.findCategories();
    const context = { days, currency, categories: categoryRows.map((c) => ({ name: c.ctg_name, group: c.ctg_group })) };
    const rows = await Promise.all([...new Set(receiptIds)].map((id) => this.row(expenseId, id)));

    const result: ReadReceiptsResult = { suggestions: [], skipped: [] };
    // A few at a time keeps within API rate limits.
    for (let i = 0; i < rows.length; i += 3) {
      await Promise.all(
        rows.slice(i, i + 3).map(async (row) => {
          const fileName = row.FileName ?? 'receipt';
          try {
            const doc = await this.readerDocument(row);
            const read = await this.reader.read(doc, context);
            if (!read.isReceipt || !read.lines.length) {
              result.skipped.push({ receiptId: row.ReceiptId, fileName, reason: 'No receipt found in this file.' });
              return;
            }
            for (const line of read.lines) {
              const category = categoryRows.find((c) => c.ctg_name === line.category);
              const inWeek = line.date !== null && days.includes(line.date);
              const warnings: string[] = [];
              if (line.date && !inWeek) warnings.push(`Dated ${line.date}, outside this week.`);
              if (line.currency && line.currency.toUpperCase() !== currency) warnings.push(`In ${line.currency.toUpperCase()}, not ${currency}.`);
              if (!category) warnings.push('Choose a category.');
              const suggestion: ReceiptSuggestion = {
                receiptId: row.ReceiptId,
                fileName,
                date: inWeek ? line.date : null,
                receiptDate: line.date,
                categoryId: category?.ctg_id ?? null,
                paidBy: line.paidBy === 'company' ? 'company' : line.paidBy === 'self' ? 'self' : category?.ctg_PaidBy?.trim() === 'S' || !category ? 'self' : 'company',
                amount: round2(Math.abs(line.amount)),
                currency: line.currency?.toUpperCase() ?? null,
                description: line.description.slice(0, 200),
                confidence: line.confidence,
                warnings,
              };
              if (suggestion.amount > 0) result.suggestions.push(suggestion);
            }
          } catch (e) {
            result.skipped.push({ receiptId: row.ReceiptId, fileName, reason: this.readFailure(e) });
          }
        }),
      );
    }
    const order = new Map(rows.map((r, i) => [r.ReceiptId, i]));
    result.suggestions.sort((a, b) => order.get(a.receiptId)! - order.get(b.receiptId)!);
    return result;
  }

  private async readerDocument(row: ExpenseReceipts): Promise<ReceiptDocument> {
    const data = await this.content(row);
    const type = row.ContentType as ReceiptType;
    const doc: ReceiptDocument = isHeic(type)
      ? { mediaType: 'image/jpeg', data: await heicToJpeg(row.FileFullPath!, data) }
      : { mediaType: type as ReceiptDocument['mediaType'], data };
    if (doc.mediaType !== 'application/pdf' && doc.data.length > READER_IMAGE_MAX) {
      throw new ReceiptReaderError('Image is larger than 5 MB. Upload a smaller photo or a PDF.');
    }
    return doc;
  }

  private readFailure(e: unknown): string {
    if (e instanceof ReceiptReaderError) return e.message;
    if (e instanceof Anthropic.RateLimitError) return 'The receipt reader is busy. Try again shortly.';
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
      this.logger.error('Receipt reader credentials were rejected.');
      return 'The receipt reader is not configured correctly. Contact your admin.';
    }
    if (e instanceof Anthropic.APIError) {
      this.logger.error(`Receipt reader failed: ${e.status} ${e.message}`);
      return 'This file could not be read. Try again.';
    }
    this.logger.error(e);
    return 'This file could not be read.';
  }

  private async content(row: ExpenseReceipts): Promise<Buffer> {
    const data = row.FileFullPath ? await this.storage.get(row.FileFullPath) : undefined;
    if (!data) throw new NotFoundException('The file is missing from storage.');
    return data;
  }

  private async row(expenseId: number, receiptId: number): Promise<ExpenseReceipts> {
    const row = await this.receipts.findById(receiptId);
    if (!row || row.ExpenseId !== expenseId) throw new NotFoundException('Receipt not found.');
    return row;
  }

  private async header(expenseId: number): Promise<ExpenseHeader> {
    const h = await this.expenses.findHeaderById(expenseId);
    if (!h) throw new NotFoundException('Expense report not found.');
    return h;
  }

  private async editable(user: UserMaster, expenseId: number): Promise<ExpenseHeader> {
    const h = await this.header(expenseId);
    if (h.exh_ResourceID.trim() !== user.usr_ID) throw new ForbiddenException('This report belongs to someone else.');
    if (!isEditableStatus(statusFromCode(h.exh_Status))) throw new ConflictException('Submitted reports can’t be changed.');
    return h;
  }

  private async viewable(user: UserMaster, expenseId: number): Promise<ExpenseHeader> {
    const h = await this.header(expenseId);
    if (h.exh_ResourceID.trim() === user.usr_ID || user.usr_Type === 'Administrator') return h;
    const route = compactRoute([h.exh_Route1, h.exh_Route2, h.exh_Route3, h.exh_Route4, h.exh_Route5]);
    if (route.includes(user.usr_ID)) return h;
    const logs = await this.routeLog.findForDocument(expenseId, 'E');
    if (logs.some((l) => l.rtl_ApproverId === user.usr_ID)) return h;
    throw new ForbiddenException('Access denied.');
  }
}

const toDto = (r: ExpenseReceipts): ExpenseReceipt => {
  const type = r.ContentType ?? 'application/octet-stream';
  return {
    id: r.ReceiptId,
    fileName: r.FileName ?? 'receipt',
    contentType: type,
    size: r.FileSize ?? 0,
    uploadedAt: r.CreatedDateTime?.toISOString() ?? null,
    previewable: type.startsWith('image/'),
  };
};
