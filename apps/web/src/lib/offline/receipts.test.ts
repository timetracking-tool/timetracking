import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { mockApi } from '@/test/render';
import { listQueued, queueReceipts, syncReceipts } from './receipts';

const USER = 'jdoe';
const photo = (name: string) => new File([new Uint8Array([1, 2, 3])], name, { type: 'image/jpeg' });

describe('receipts queued offline', () => {
  it('uploads them per report when back online, and keeps refused ones with the reason', async () => {
    await queueReceipts(USER, 5, [photo('taxi.jpg'), photo('hotel.jpg')]);
    await queueReceipts(USER, 6, [photo('lunch.jpg')]);
    expect((await listQueued(USER, 5)).map((r) => r.name)).toEqual(['taxi.jpg', 'hotel.jpg']);

    const uploads: string[][] = [];
    mockApi({});
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      const files = (init!.body as FormData).getAll('files') as File[];
      uploads.push(files.map((f) => f.name));
      return String(url).includes('/expense-reports/6/')
        ? new Response(JSON.stringify({ title: 'This report has been submitted.' }), { status: 409 })
        : new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
    });

    await syncReceipts(new QueryClient(), USER);
    expect(uploads).toEqual([['taxi.jpg', 'hotel.jpg'], ['lunch.jpg']]);
    expect(await listQueued(USER, 5)).toEqual([]);
    const [refused] = await listQueued(USER, 6);
    expect(refused?.error).toBe('This report has been submitted.');

    // Refused files aren't retried.
    await syncReceipts(new QueryClient(), USER);
    expect(uploads).toHaveLength(2);
  });

  it('stops at the first sign of being offline and keeps everything', async () => {
    await queueReceipts(USER, 5, [photo('taxi.jpg')]);
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    await syncReceipts(new QueryClient(), USER);
    const [kept] = await listQueued(USER, 5);
    expect(kept?.name).toBe('taxi.jpg');
    expect(kept?.error).toBeUndefined();
  });
});
