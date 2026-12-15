import convert from 'heic-convert';

export type ReceiptType = 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/heic' | 'image/heif';

const HEIC_BRANDS = ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis'];
const HEIF_BRANDS = ['mif1', 'msf1', 'heif'];

/** File type from its first bytes; the browser's content type and the extension are not trusted. */
export function sniffReceiptType(buf: Buffer): ReceiptType | null {
  if (buf.subarray(0, 1024).includes('%PDF-')) return 'application/pdf';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.subarray(4, 8).toString('latin1') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('latin1');
    if (HEIC_BRANDS.includes(brand)) return 'image/heic';
    if (HEIF_BRANDS.includes(brand)) return 'image/heif';
  }
  return null;
}

export const extensionOf = (type: ReceiptType) =>
  ({ 'application/pdf': '.pdf', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/heic': '.heic', 'image/heif': '.heif' })[type];

export const isHeic = (type: string | null) => type === 'image/heic' || type === 'image/heif';

/** Multer decodes multipart file names as latin1; restore UTF-8 and drop path parts and control characters. */
export function cleanFileName(raw: string, type: ReceiptType): string {
  const utf8 = Buffer.from(raw, 'latin1').toString('utf8');
  const name = (utf8.includes('�') ? raw : utf8)
    .split(/[\\/]/)
    .pop()!
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(-200);
  return name || `receipt${extensionOf(type)}`;
}

const jpegCache = new Map<string, Buffer>();

/** HEIC/HEIF as JPEG, for browsers that can't show HEIC and for the receipt reader. */
export async function heicToJpeg(cacheKey: string, data: Buffer): Promise<Buffer> {
  const hit = jpegCache.get(cacheKey);
  if (hit) return hit;
  const jpeg = Buffer.from(await convert({ buffer: data, format: 'JPEG', quality: 0.8 }));
  if (jpegCache.size >= 50) jpegCache.delete(jpegCache.keys().next().value!);
  jpegCache.set(cacheKey, jpeg);
  return jpeg;
}
