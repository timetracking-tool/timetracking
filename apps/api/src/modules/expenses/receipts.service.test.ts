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
import { ReadResult, ReceiptReader, ReceiptReaderError } from './receipt-reader';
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
  results: (ReadResult | Error)[] = [];
  async read() {
    const next = this.results.shift()!;
    if (next instanceof Error) throw next;
    return next;
  }
}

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
          { date: days[1]!, category: 'Food - Lunch', amount: 34.024, currency, description: 'Cafe lunch', paidBy: 'unknown', confidence: 'high' },
          { date: '2001-01-01', category: null, amount: -12, currency: 'eur', description: 'Parking', paidBy: 'company', confidence: 'low' },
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

  it('only lets the owner change receipts on an editable report', async () => {
    const submitted = db.tables.ExpenseHeader.find((h) => h.exh_ResourceID === 'res01' && h.exh_Status === 20)!;
    await expect(upload(submitted.exh_ID, jpeg(1))).rejects.toThrow('can’t be changed');
  });
});
