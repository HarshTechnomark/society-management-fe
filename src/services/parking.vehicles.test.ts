import { beforeEach, describe, expect, it } from 'vitest';
import { cacheItemRaw, lookupRaw, pageOf, stickerRaw, vehicleRaw } from '@/test/parkingVehiclesFixtures';
import { mockApi, ok, resetAll } from '@/test/helpers';
import {
  mapCacheFeed,
  mapLookup,
  mapSticker,
  mapVehicle,
  mapVehicleWrite,
  parkingVehiclesService as svc,
} from './parking.vehicles';

beforeEach(() => resetAll());

const urlOf = (api: ReturnType<typeof mockApi>, i = -1) => new URL(String(api.fn.mock.calls.at(i)?.[0]));
const headersOf = (api: ReturnType<typeof mockApi>, i = -1) =>
  (api.fn.mock.calls.at(i)?.[1] as RequestInit).headers as Record<string, string>;

describe('parking.vehicles mappers', () => {
  it('maps the 8.11 vehicle with documents and stickers, and write warnings', () => {
    const v = mapVehicle(vehicleRaw());
    expect(v.unit).toEqual({ id: 101, label: 'A-1203' });
    expect(v.owner).toEqual({ residentId: 5101, name: 'Riya Shah' });
    expect(v.documents).toEqual({ RC: true, INSURANCE: true, PUC: false });
    expect(v.stickers[0].stickerNo).toBe('PKS/2026-27/000045');
    const w = mapVehicleWrite(vehicleRaw({ warnings: ['INSURANCE_EXPIRED', 'NOPE', 'OVER_LIMIT'] }));
    expect(w.warnings).toEqual(['INSURANCE_EXPIRED', 'OVER_LIMIT']);
    expect(mapVehicle(vehicleRaw({ owner: null, regNo: null, regNoDisplay: '[removed]' })).owner).toBeNull();
  });

  it('maps a sticker and the three lookup kinds, never copying a phone', () => {
    expect(mapSticker(stickerRaw({ feeInvoiceId: 77 })).feeInvoiceId).toBe(77);
    const r = mapLookup(lookupRaw({ mobile: '9876543210', phone: '9876543210' }));
    expect(r.kind).toBe('RESIDENT');
    expect(JSON.stringify(r)).not.toContain('9876543210');
    expect(
      mapLookup({
        kind: 'GUEST',
        regNo: 'KA01AB0001',
        guestName: 'Amit',
        hostUnitLabel: 'B-201',
        slotCode: 'G-01',
        guestEndsAt: '2026-11-16T14:30:00.000Z',
        status: 'ACTIVE',
      }),
    ).toMatchObject({ kind: 'GUEST', slotCode: 'G-01', hostUnitLabel: 'B-201' });
    expect(mapLookup({ kind: 'NONE', regNo: 'KA01AB0002' })).toEqual({ kind: 'NONE', regNo: 'KA01AB0002' });
  });

  it('maps the cache feed', () => {
    const f = mapCacheFeed({
      full: true,
      serverTime: '2026-11-16T12:30:00.000Z',
      items: [cacheItemRaw(), cacheItemRaw({ regNo: null, deleted: true })],
    });
    expect(f.full).toBe(true);
    expect(f.items).toHaveLength(2);
    expect(f.items[1].deleted).toBe(true);
  });
});

describe('parkingVehiclesService', () => {
  it('lists vehicles with a comma status list and paging, and counts the pending ones', async () => {
    const api = mockApi({ 'GET /vehicles': ok([vehicleRaw()], 'OK', pageOf(6, 1)) });
    const r = await svc.list({ status: ['PENDING_VERIFICATION', 'BLOCKED'], q: 'MH12', page: 2, limit: 20 });
    expect(r.items).toHaveLength(1);
    const u = urlOf(api);
    expect(u.searchParams.get('status')).toBe('PENDING_VERIFICATION,BLOCKED');
    expect(u.searchParams.get('q')).toBe('MH12');
    expect(u.searchParams.get('page')).toBe('2');
    expect(await svc.pendingCount()).toBe(6);
    expect(urlOf(api).searchParams.get('status')).toBe('PENDING_VERIFICATION');
  });

  it('sends an Idempotency-Key on create, issue, replace and renew, and none on verify', async () => {
    const api = mockApi({
      'POST /vehicles': ok(vehicleRaw({ warnings: [] })),
      'POST /vehicles/3301/verify': ok(vehicleRaw({ warnings: [] })),
      'POST /parking/stickers': ok(stickerRaw()),
      'POST /parking/stickers/801/replace': ok(stickerRaw({ id: 802 })),
      'POST /parking/stickers/801/renew': ok(stickerRaw({ version: 2 })),
    });
    await svc.create({ unitId: 101, regNo: 'MH12AB1234', vehicleClass: 'FOUR_WHEELER' });
    expect(headersOf(api)['Idempotency-Key']).toBeTruthy();
    await svc.verify(3301, { version: 4, decision: 'APPROVE' });
    expect(headersOf(api)['Idempotency-Key']).toBeUndefined();
    expect(api.last('POST', '/vehicles/3301/verify')?.body).toEqual({ version: 4, decision: 'APPROVE' });
    await svc.issueSticker({ vehicleId: 3301 });
    expect(headersOf(api)['Idempotency-Key']).toBeTruthy();
    expect((await svc.replaceSticker(801, { version: 1, reason: 'DAMAGED' })).id).toBe(802);
    expect(headersOf(api)['Idempotency-Key']).toBeTruthy();
    await svc.renewSticker(801, { version: 1 });
    expect(headersOf(api)['Idempotency-Key']).toBeTruthy();
  });

  it('reads the document link, the admin and gate lookups, search and the cache delta', async () => {
    const api = mockApi({
      'GET /vehicles/3301/documents/RC/download-url': ok({ url: '/f/1', expiresAt: '2026-11-16T10:05:00Z' }),
      'GET /vehicles/lookup': ok(lookupRaw()),
      'GET /gate/vehicles/lookup': ok(lookupRaw({ status: 'BLOCKED' })),
      'GET /gate/vehicles/search': ok([lookupRaw()]),
      'GET /gate/vehicles/cache': ok({ full: false, serverTime: '2026-11-16T12:30:00.000Z', items: [] }),
    });
    expect((await svc.documentUrl(3301, 'RC')).url).toBe('/f/1');
    expect((await svc.lookup('mh 12 ab 1234')).kind).toBe('RESIDENT');
    expect(urlOf(api).searchParams.get('regNo')).toBe('mh 12 ab 1234');
    const g = await svc.gateLookup('MH12AB1234');
    expect(g.kind === 'RESIDENT' && g.status).toBe('BLOCKED');
    expect(await svc.gateSearch('AB12')).toHaveLength(1);
    expect(urlOf(api).searchParams.get('q')).toBe('AB12');
    await svc.gateCache('2026-11-16T12:00:00.000Z');
    expect(urlOf(api).searchParams.get('since')).toBe('2026-11-16T12:00:00.000Z');
    expect(headersOf(api)['X-User-Activity']).toBe('0');
  });

  it('lists stickers with every status as a comma list', async () => {
    const api = mockApi({ 'GET /parking/stickers': ok([stickerRaw()], 'OK', pageOf(1)) });
    await svc.stickers({ status: ['ISSUED', 'LOST'], tagType: 'RFID_TAG', expiringWithinDays: 30 });
    const u = urlOf(api);
    expect(u.searchParams.get('status')).toBe('ISSUED,LOST');
    expect(u.searchParams.get('tagType')).toBe('RFID_TAG');
    expect(u.searchParams.get('expiringWithinDays')).toBe('30');
  });
});
