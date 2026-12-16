import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/apiClient';
import { configureFileUploader } from '@/lib/fileUpload';
import { configureGateApi } from '../api';
import { gateNet } from './net';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const meta = {
  purpose: 'VISITOR_PHOTO',
  fileName: 'm-1.jpg',
  mimeType: 'image/jpeg',
  sizeBytes: 3,
  societyId: 2,
  ownerUserId: 7,
};

/** A fake backend: `/files/upload-url` answers `filesRoute`, `/dev/files` answers `devRoute`. */
function backend(filesRoute: Response | 'down', devRoute: () => Response | 'down') {
  return vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
    const url = String(input);
    if (url.includes('/files/upload-url')) {
      if (filesRoute === 'down') throw new TypeError('Failed to fetch');
      return filesRoute.clone();
    }
    if (url.includes('/dev/files')) {
      const r = devRoute();
      if (r === 'down') throw new TypeError('Failed to fetch');
      return r;
    }
    if (url.startsWith('https://storage.test/')) return new Response(null, { status: 200 });
    if (/\/files\/\d+\/complete/.test(url)) return json(200, { success: true, data: {} });
    return json(404, { success: false, code: 'NOT_FOUND' });
  });
}

let fetchMock: ReturnType<typeof backend>;
const use = (f: ReturnType<typeof backend>) => {
  fetchMock = f;
  configureGateApi({ fetch: f as unknown as typeof fetch });
  return gateNet(() => f as unknown as typeof fetch);
};
const notFound = () => json(404, { success: false, code: 'NOT_FOUND', message: 'Route not found' });
const calledWith = (part: string) => fetchMock.mock.calls.filter(([u]) => String(u).includes(part));

beforeEach(() => configureFileUploader(null));
afterEach(() => configureFileUploader(null));

describe('engine media upload: one function', () => {
  it('uses the module 01 flow (upload-url, PUT, complete) when the backend has it', async () => {
    const net = use(
      backend(
        json(201, { success: true, data: { fileId: 41, uploadUrl: 'https://storage.test/put/41' } }),
        () => json(201, { success: true, data: { fileId: 99 } }),
      ),
    );
    expect(await net.upload(meta, new Uint8Array([1, 2, 3]).buffer, 'm-1')).toBe(41);
    expect(calledWith('/dev/files')).toHaveLength(0);
  });

  it('no /files/upload-url route (404): falls back to POST /dev/files with the session society and guard, raw body', async () => {
    const net = use(backend(notFound(), () => json(201, { success: true, data: { fileId: 77 } })));
    const id = await net.upload(meta, new Uint8Array([1, 2, 3]).buffer, 'm-1');
    expect(id).toBe(77);
    const [url, init] = calledWith('/dev/files')[0] as [string, RequestInit];
    expect(Object.fromEntries(new URL(url).searchParams)).toEqual({
      societyId: '2',
      ownerUserId: '7',
      name: 'm-1.jpg',
      purpose: 'VISITOR_PHOTO',
    });
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('image/jpeg');
    expect((init.body as ArrayBuffer).byteLength).toBe(3);
    // the missing route is remembered: the next upload goes straight to the development route
    await net.upload(meta, new ArrayBuffer(3), 'm-2');
    expect(calledWith('/files/upload-url')).toHaveLength(1);
    expect(calledWith('/dev/files')).toHaveLength(2);
  });

  it('does not use the app-wide registered uploader (production builds have none)', async () => {
    const upload = vi.fn().mockResolvedValue({ fileId: 5 });
    configureFileUploader({ upload });
    const net = use(backend(notFound(), () => json(201, { success: true, data: { fileId: 8 } })));
    expect(await net.upload(meta, new ArrayBuffer(3), 'm-1')).toBe(8);
    expect(upload).not.toHaveBeenCalled();
  });

  it('errors: network → status 0, no session → status 0, production backend (404) → 404, 503 stays 503', async () => {
    const down = use(backend(notFound(), () => 'down'));
    await expect(down.upload(meta, new ArrayBuffer(3), 'm-1')).rejects.toMatchObject({
      status: 0,
      code: 'NETWORK_ERROR',
    });
    const noSession = use(backend(notFound(), () => json(201, { success: true, data: { fileId: 1 } })));
    await expect(
      noSession.upload({ ...meta, ownerUserId: null }, new ArrayBuffer(3), 'm-1'),
    ).rejects.toMatchObject({ status: 0 });
    const prod = use(backend(notFound(), () => notFound()));
    const e = await prod.upload(meta, new ArrayBuffer(3), 'm-1').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ status: 404, code: 'NOT_FOUND' });
    const busy = use(backend(notFound(), () => json(503, { success: false, code: 'UNAVAILABLE' })));
    await expect(busy.upload(meta, new ArrayBuffer(3), 'm-1')).rejects.toMatchObject({ status: 503 });
  });

  it('a 5xx from /files/upload-url is not a missing route: no fallback, retried later', async () => {
    const net = use(
      backend(json(503, { success: false, code: 'UNAVAILABLE' }), () =>
        json(201, { success: true, data: { fileId: 1 } }),
      ),
    );
    await expect(net.upload(meta, new ArrayBuffer(3), 'm-1')).rejects.toMatchObject({ status: 503 });
    expect(calledWith('/dev/files')).toHaveLength(0);
  });
});
