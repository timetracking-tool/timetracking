import { weekDays } from '@timetrax/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { isoOf } from '../../common/dates';
import { MemoryDb } from '../../db/memory/memory-db';
import {
  MemoryExpensesRepository,
  MemoryProjectsRepository,
  MemoryReceiptsRepository,
  MemoryReferenceRepository,
  MemoryRouteLogRepository,
} from '../../db/memory/memory.repositories';
import { MemoryFileStorage } from '../../storage/file-storage';
import { cleanFileName, sniffReceiptType } from './receipt-files';
import { ReadResult, ReceiptContext, ReceiptReader, ReceiptReaderError } from './receipt-reader';
import { ReceiptsService } from './receipts.service';

const jpeg = (n: number) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, n]);
const pdf = Buffer.from('%PDF-1.7\n');
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const heic = Buffer.concat([Buffer.from([0, 0, 0, 0x1c]), Buffer.from('ftypheic')]);

describe('sniffReceiptType', () => {
  it('reads the type from the file bytes', () => {
    expect(sniffReceiptType(pdf)).toBe('application/pdf');
    expect(sniffReceiptType(jpeg(1))).toBe('image/jpeg');
    expect(sniffReceiptType(png)).toBe('image/png');
    expect(sniffReceiptType(heic)).toBe('image/heic');
    expect(sniffReceiptType(Buffer.from('<html><script>'))).toBeNull();
  });

  it('cleans file names', () => {
    expect(cleanFileName('C:\\fakepath\\receipt.pdf', 'application/pdf')).toBe('receipt.pdf');
    expect(cleanFileName(Buffer.from('reçu.jpg', 'utf8').toString('latin1'), 'image/jpeg')).toBe('reçu.jpg');
    expect(cleanFileName('', 'image/png')).toBe('receipt.png');
  });
});

class FakeReader extends ReceiptReader {
  readonly available = true;
  results: (ReadResult | Error | ((ctx: ReceiptContext) => Promise<ReadResult>))[] = [];
  async read(_doc: unknown, ctx: ReceiptContext) {
    const next = this.results.shift()!;
    if (next instanceof Error) throw next;
    return typeof next === 'function' ? next(ctx) : next;
  }
}

const line = (o: Partial<ReadResult['lines'][number]> = {}): ReadResult['lines'][number] => ({
  date: null,
  category: null,
  amount: 10,
  currency: null,
  description: 'Taxi',
  paidBy: 'self',
  confidence: 'high',
  duplicateOf: null,
  ...o,
});

describe('ReceiptsService', () => {
  let db: MemoryDb;
  let reader: FakeReader;
  let service: ReceiptsService;
  const user = () => db.tables.UserMaster.find((u) => u.usr_ID === 'res01')!;
  const draftId = () =>
    db.tables.ExpenseHeader.find((h) => h.exh_ResourceID === 'res01' && h.exh_Status === 10 && !h.exh_SubmittedDate)!.exh_ID;

  beforeEach(() => {
    db = new MemoryDb();
    reader = new FakeReader();
    service = new ReceiptsService(
      new MemoryExpensesRepository(db),
      new MemoryReceiptsRepository(db),
      new MemoryProjectsRepository(db),
      new MemoryReferenceRepository(db),
      new MemoryRouteLogRepository(db),
      new MemoryFileStorage(),
      reader,
    );
  });

  const upload = (id: number, ...files: Buffer[]) =>
    service.upload(user(), id, files.map((buffer, i) => ({ originalname: `r${i}.bin`, buffer, size: buffer.length })));

  it('stores receipts and rejects duplicates and unknown types', async () => {
    const id = draftId();
    const list = await upload(id, jpeg(1), pdf);
    expect(list.map((r) => r.contentType)).toEqual(['image/jpeg', 'application/pdf']);
    expect(list.map((r) => r.fileName)).toEqual(['r0.bin', 'r1.bin']);
    await expect(upload(id, jpeg(1))).rejects.toThrow('already attached');
    await expect(upload(id, Buffer.from('MZ'))).rejects.toThrow('use PDF, JPG, PNG or HEIC');
  });

  it('turns reader output into suggestions without saving lines', async () => {
    const id = draftId();
    const h = db.tables.ExpenseHeader.find((x) => x.exh_ID === id)!;
    const days = weekDays(isoOf(h.exh_FromDate));
    const currency = h.exh_Currency!.trim();
    const [a, b, c] = await upload(id, jpeg(1), jpeg(2), jpeg(3));
    reader.results = [
      {
        isReceipt: true,
        lines: [
          { date: days[1]!, category: 'Food - Lunch', amount: 34.024, currency, description: 'Cafe lunch', paidBy: 'unknown', confidence: 'high', duplicateOf: null },
          { date: '2001-01-01', category: null, amount: -12, currency: 'eur', description: 'Parking', paidBy: 'company', confidence: 'low', duplicateOf: null },
        ],
      },
      { isReceipt: false, lines: [] },
      new ReceiptReaderError('This file could not be read.'),
    ];
    const linesBefore = db.tables.ExpenseDetails.filter((l) => l.exd_ID === id).length;

    const res = await service.read(user(), id, [a!.id, b!.id, c!.id]);

    expect(res.suggestions).toHaveLength(2);
    expect(res.suggestions[0]).toMatchObject({ receiptId: a!.id, date: days[1], amount: 34.02, paidBy: 'self', warnings: [] });
    expect(res.suggestions[0]!.categoryId).toBe(db.tables.ExpenseCategories.find((x) => x.ctg_name === 'Food - Lunch')!.ctg_id);
    expect(res.suggestions[1]).toMatchObject({ date: null, receiptDate: '2001-01-01', categoryId: null, amount: 12, currency: 'EUR', paidBy: 'company' });
    expect(res.suggestions[1]!.warnings).toHaveLength(3);
    expect(res.skipped.map((s) => s.receiptId).sort()).toEqual([b!.id, c!.id].sort());
    expect(db.tables.ExpenseDetails.filter((l) => l.exd_ID === id)).toHaveLength(linesBefore);
  });

  it('searches unsaved lines and the person\'s nearby reports for duplicates', async () => {
    const id = draftId();
    const h = db.tables.ExpenseHeader.find((x) => x.exh_ID === id)!;
    const days = weekDays(isoOf(h.exh_FromDate));
    const taxi = db.tables.ExpenseCategories[0]!;
    const otherId = Math.max(...db.tables.ExpenseHeader.map((x) => x.exh_ID)) + 1;
    db.tables.ExpenseHeader.push({ ...h, exh_ID: otherId, exh_FromDate: new Date(h.exh_FromDate.getTime() - 7 * 86_400_000), exh_Status: 90 });
    db.tables.ExpenseDetails.push({ exd_ID: otherId, exd_Date: new Date(`${days[0]}T00:00:00Z`), exh_ExpenseType: String(taxi.ctg_id), exh_Remiburse: 'Self', exh_Amount: 18.4, exd_Description: 'Cab' });
    const [a] = await upload(id, jpeg(1));
    let found: Awaited<ReturnType<ReceiptContext['findSimilar']>> = [];
    reader.results = [
      async (ctx) => {
        found = await ctx.findSimilar({ date: days[1]!, amount: 18.4 });
        return { isReceipt: true, lines: [line({ date: days[1]!, amount: 18.4, duplicateOf: 'Already on this report: Taxi' })] };
      },
    ];

    const res = await service.read(user(), id, [a!.id], [{ date: days[2]!, categoryId: taxi.ctg_id, paidBy: 'self', amount: 18.4, description: 'Taxi home' }]);

    expect(found.map((f) => f.where)).toEqual(['this report', expect.stringMatching(/^report for the week of .* \(Approved\)$/)]);
    expect(found[0]).toMatchObject({ description: 'Taxi home', category: taxi.ctg_name, amount: 18.4 });
    expect(res.suggestions[0]!.duplicate).toBe('Already on this report: Taxi');
  });

  it('flags a second receipt with the same date and amount in one read', async () => {
    const id = draftId();
    const day = weekDays(isoOf(db.tables.ExpenseHeader.find((x) => x.exh_ID === id)!.exh_FromDate))[1]!;
    const [a, b] = await upload(id, jpeg(1), jpeg(2));
    reader.results = [
      { isReceipt: true, lines: [line({ date: day, amount: 25 })] },
      { isReceipt: true, lines: [line({ date: day, amount: 25 })] },
    ];
    const res = await service.read(user(), id, [a!.id, b!.id]);
    expect(res.suggestions.map((s) => s.duplicate)).toEqual([null, `Same date and amount as ${a!.fileName}.`]);
  });

  it('only lets the owner change receipts on an editable report', async () => {
    const submitted = db.tables.ExpenseHeader.find((h) => h.exh_ResourceID === 'res01' && h.exh_Status === 20)!;
    await expect(upload(submitted.exh_ID, jpeg(1))).rejects.toThrow('can’t be changed');
  });
});
