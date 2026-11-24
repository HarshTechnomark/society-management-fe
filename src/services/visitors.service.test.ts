import { beforeEach, describe, expect, it } from 'vitest';
import { blacklistRaw, deliveryRaw, entryRaw, list, passRaw, summaryRaw } from '@/test/gateFixtures';
import { err, mockApi, ok, resetAll } from '@/test/helpers';
import {
  BLACKLIST_LIST_KEYS,
  DELIVERY_LIST_KEYS,
  ENTRY_LIST_KEYS,
  PASS_LIST_KEYS,
  pick,
  visitorsService,
} from './visitors.service';
import { mapDelivery, mapEntry, mapEntryDetail, mapPass, weekdays } from './visitorsMappers';

beforeEach(resetAll);

const url = (api: ReturnType<typeof mockApi>, i = 0) => new URL(String(api.fn.mock.calls[i][0]));
const key = (api: ReturnType<typeof mockApi>, i = 0) =>
  new Headers((api.fn.mock.calls[i][1] as RequestInit).headers).get('Idempotency-Key');

describe('visitor log', () => {
  it('maps the entry list with paging and approvedVia from decisionSource', async () => {
    mockApi({ 'GET /visitors/entries': ok([entryRaw(), entryRaw({ id: 9022 })], 'OK', list([1, 2])) });
    const r = await visitorsService.entries({ status: 'INSIDE' });
    expect(r.items.map(i => i.id)).toEqual([9021, 9022]);
    expect(r.items[0].approvedVia).toBe('Web push');
    expect(r.items[0].entryGate?.name).toBe('Main Gate');
    expect(r.items[0].visitor.mobileMasked).toBe('98XXXXX678');
    expect(r.total).toBe(2);
  });
  it('also reads { items, pagination } in data', async () => {
    mockApi({
      'GET /visitors/entries': ok({ items: [entryRaw()], pagination: { total: 41, totalPages: 3 } }),
    });
    const r = await visitorsService.entries();
    expect(r.totalPages).toBe(3);
    expect(r.total).toBe(41);
  });
  it('sends only the 8.11.1 query names and drops a one letter search', async () => {
    const api = mockApi({ 'GET /visitors/entries': ok([]) });
    await visitorsService.entries({ visitorType: 'CAB', q: 'a', page: 2, bogus: 1, from: '' } as never);
    const u = url(api);
    for (const k of u.searchParams.keys()) expect(ENTRY_LIST_KEYS).toContain(k);
    expect(u.searchParams.get('q')).toBeNull();
    expect(u.searchParams.get('from')).toBeNull();
    expect(u.searchParams.get('visitorType')).toBe('CAB');
  });
  it('exports the CSV with the filters but without paging', async () => {
    const api = mockApi({ 'GET /visitors/entries/export': ok('x') });
    await visitorsService.exportCsv({ status: 'INSIDE', page: 3, limit: 20 }).catch(() => undefined);
    const u = url(api);
    expect(u.searchParams.get('page')).toBeNull();
    expect(u.searchParams.get('status')).toBe('INSIDE');
  });
  it('reads the detail with its timeline and a photo URL; a removed photo is null', async () => {
    mockApi({
      'GET /visitors/entries/9021': ok({
        ...entryRaw(),
        timeline: [{ at: '2026-10-30T12:30:00.000Z', event: 'Arrived', byName: 'Guard' }],
      }),
      'GET /visitors/entries/9021/photo-url': ok({
        url: 'https://files/x.jpg',
        expiresAt: '2026-10-30T12:35:00.000Z',
      }),
      'GET /visitors/entries/9022/photo-url': err(404, 'PHOTO_NOT_AVAILABLE'),
    });
    const d = await visitorsService.entry(9021);
    expect(d.timeline[0].label).toBe('Arrived');
    expect(await visitorsService.photoUrl(9021)).toBe('https://files/x.jpg');
    expect(await visitorsService.photoUrl(9022)).toBeNull();
  });
  it('reveals the full mobile on demand: the number, null when anonymised, errors thrown', async () => {
    const api = mockApi({
      'GET /visitors/entries/9021/mobile': ok({ mobile: '9876500678' }),
      'GET /visitors/entries/9022/mobile': ok({ mobile: null }),
      'GET /visitors/entries/9023/mobile': err(403, 'FORBIDDEN'),
    });
    expect(await visitorsService.revealMobile(9021)).toBe('9876500678');
    expect(await visitorsService.revealMobile(9022)).toBeNull();
    await expect(visitorsService.revealMobile(9023)).rejects.toMatchObject({ status: 403 });
    expect(api.calls.filter(c => c.path === '/visitors/entries/9021/mobile')).toHaveLength(1);
  });
  it('keeps only the masked mobile on an entry even if a full one is sent', () => {
    const e = mapEntry(entryRaw({ visitor: { ...entryRaw().visitor, mobile: '9876500678' } }));
    expect(e.visitor).not.toHaveProperty('mobile');
    expect(e.visitor.mobileMasked).toBe('98XXXXX678');
  });
  it('closes a stale entry with reason and version', async () => {
    const api = mockApi({ 'POST /visitors/entries/9021/exit': ok(entryRaw({ status: 'EXITED' })) });
    const e = await visitorsService.exit(9021, { reason: 'Left', version: 2 });
    expect(e.status).toBe('EXITED');
    expect(api.last('POST', '/visitors/entries/9021/exit')?.body).toEqual({ reason: 'Left', version: 2 });
  });
});

describe('summary, passes, deliveries and blacklist', () => {
  it('maps the summary (8.11.4)', async () => {
    mockApi({ 'GET /visitors/summary': ok(summaryRaw({ patrolCompliancePct: null })) });
    const s = await visitorsService.summary();
    expect(s.insideNow).toBe(4);
    expect(s.guardsOnDuty[0].patrolPct).toBe(92);
    expect(s.patrolCompliancePct).toBeNull();
    expect(s.latestInside[0].visitorName).toBe('Asha Patil');
  });
  it('creates a pass with an Idempotency-Key and cancels with version', async () => {
    const api = mockApi({
      'POST /visitors/passes': ok(passRaw()),
      'POST /visitors/passes/77/cancel': ok(passRaw({ status: 'CANCELLED' })),
    });
    await visitorsService.createPass({
      passType: 'ONE_TIME',
      unitId: 340,
      visitorType: 'GUEST',
      visitorName: 'Rahul',
      validFrom: 'a',
      validUntil: 'b',
    });
    expect(key(api)).toBeTruthy();
    const c = await visitorsService.cancelPass(77, { version: 1 });
    expect(c.status).toBe('CANCELLED');
    expect(key(api, 1)).toBeNull();
  });
  it('keeps list queries strict for passes, deliveries and blacklist', async () => {
    const api = mockApi({
      'GET /visitors/passes': ok([passRaw()]),
      'GET /visitors/deliveries': ok([deliveryRaw()]),
      'GET /visitors/blacklist': ok([blacklistRaw()]),
    });
    await visitorsService.passes({ status: 'ACTIVE', sortBy: 'x' } as never);
    await visitorsService.deliveries({ status: 'AT_GATE', q: 'amazon' } as never);
    await visitorsService.blacklist({ action: 'BLOCK', unitId: 3 } as never);
    for (const [i, keys] of [PASS_LIST_KEYS, DELIVERY_LIST_KEYS, BLACKLIST_LIST_KEYS].entries())
      for (const k of url(api, i).searchParams.keys()) expect(keys).toContain(k);
  });
  it('adds to the blacklist with an Idempotency-Key, edits and removes with version', async () => {
    const api = mockApi({
      'POST /visitors/blacklist': ok(blacklistRaw()),
      'PATCH /visitors/blacklist/5': ok(blacklistRaw({ action: 'WATCH' })),
      'POST /visitors/blacklist/5/remove': ok(blacklistRaw({ status: 'REMOVED' })),
    });
    await visitorsService.addBlacklist({ mobile: '9820000021', action: 'BLOCK', reason: 'Theft case' });
    expect(key(api)).toBeTruthy();
    expect((await visitorsService.updateBlacklist(5, { action: 'WATCH', version: 1 })).action).toBe('WATCH');
    expect((await visitorsService.removeBlacklist(5, { reason: 'Settled', version: 2 })).status).toBe(
      'REMOVED',
    );
  });
  it('marks a parcel returned with reason and version', async () => {
    const api = mockApi({ 'POST /visitors/deliveries/41/return': ok(deliveryRaw({ status: 'RETURNED' })) });
    await visitorsService.returnDelivery(41, { reason: 'Refused', version: 1 });
    expect(api.calls[0].body).toEqual({ reason: 'Refused', version: 1 });
  });
});

describe('mappers', () => {
  it('fills safe defaults for missing fields and flat shapes', () => {
    const e = mapEntry({ id: '5', visitorName: 'X', entryGateName: 'Gate 3', decisionSource: 'PHONE_CALL' });
    expect(e.id).toBe(5);
    expect(e.visitor.name).toBe('X');
    expect(e.entryGate?.name).toBe('Gate 3');
    expect(e.approvedVia).toBe('Phone call');
    expect(e.version).toBe(1);
    expect(
      mapEntryDetail({ entry: entryRaw(), timeline: [{ createdAt: 'x', action: 'Y' }] }).timeline[0].label,
    ).toBe('Y');
  });
  it('reads weekdays as names or as the bitmask', () => {
    expect(weekdays(['mon', 'FRI', 'xx'])).toEqual(['MON', 'FRI']);
    expect(weekdays(1 + 16 + 64)).toEqual(['MON', 'FRI', 'SUN']);
    expect(weekdays(null)).toEqual([]);
    expect(
      mapPass(passRaw({ passType: 'RECURRING', daysOfWeek: 31, windowStart: '07:00:00' })).windowStart,
    ).toBe('07:00');
  });
  it('keeps only the masked visitor mobile of a pass', () => {
    const p = mapPass(passRaw({ visitorMobile: '9820011111' }));
    expect(p.visitorMobileMasked).toBe('98XXXXX111');
    expect(p).not.toHaveProperty('visitorMobile');
    expect(mapPass(passRaw({ visitorMobileMasked: null })).visitorMobileMasked).toBeNull();
  });
  it('works out a parcel age when the API leaves it out', () => {
    const now = Date.parse('2026-11-19T08:00:00.000Z');
    expect(mapDelivery(deliveryRaw({ ageHours: undefined }), now).ageHours).toBe(24);
  });
  it('pick trims the search and drops unknown keys', () => {
    expect(pick({ q: '  ab ', x: 1, page: 1 }, ['q', 'page'])).toEqual({ q: 'ab', page: 1 });
  });
});
