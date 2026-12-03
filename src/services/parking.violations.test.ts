import { beforeEach, describe, expect, it } from 'vitest';
import { mockApi, ok, resetAll } from '@/test/helpers';
import {
  againstRaw,
  boardRaw,
  createdRaw,
  guestRaw,
  insideEntryRaw,
  offenderRaw,
  pageOf,
  violationDetailRaw,
  violationRaw,
} from '@/test/parkingViolationsFixtures';
import {
  DEFAULT_FINE_PAISE,
  gateGuestParkingService as gateGuest,
  gateParkingViolationsService as gateViol,
  meGuestParkingService as meGuest,
  meParkingViolationsService as meViol,
  parkingGuestService as guest,
  parkingViolationsService as svc,
} from './parking.violations';
import { mapMyViolations, mapViolation } from './parking.violationsMappers';

beforeEach(() => resetAll());

type Api = ReturnType<typeof mockApi>;
const lastUrl = (api: Api) => new URL(String(api.fn.mock.calls.at(-1)?.[0]));
const lastHeaders = (api: Api) =>
  ((api.fn.mock.calls.at(-1)?.[1] as RequestInit).headers ?? {}) as Record<string, string>;

describe('parking violation mappers', () => {
  it('maps the admin item with the reporter and the resident list without it', () => {
    const v = mapViolation(violationRaw({ isConfirmed: 1 }));
    expect(v.reporter).toEqual({ name: 'Asha Rao', unitLabel: 'A-0101', source: 'RESIDENT' });
    expect(v.isConfirmed).toBe(true);
    expect(v.slot).toEqual({ id: 45, slotCode: 'B1-045' });
    const mine: Record<string, unknown> = { ...violationRaw() };
    delete mine.reporter;
    const m = mapMyViolations({ reportedByMe: [mine], againstMyUnits: [againstRaw()] });
    expect(m.reportedByMe[0]!.reporter).toBeNull();
    expect(m.againstMyUnits[0]).not.toHaveProperty('reporter');
    expect(m.againstMyUnits[0]!.photoUrl).toBe('https://files.test/77');
  });
});

describe('parkingViolationsService (8.14, 8.15)', () => {
  it('lists with a comma status list and drops empty filters', async () => {
    const api = mockApi({
      'GET /parking/violations': ok([violationRaw()], 'OK', { pagination: pageOf([1]) }),
    });
    const r = await svc.list({
      status: ['RESOLVED', 'DISMISSED'],
      violationType: undefined,
      regNo: '',
      page: 2,
    });
    expect(r.items[0]!.violationNo).toBe('PVL/2026-27/000012');
    const u = lastUrl(api);
    expect(u.searchParams.get('status')).toBe('RESOLVED,DISMISSED');
    expect(u.searchParams.has('regNo')).toBe(false);
    expect(u.searchParams.get('page')).toBe('2');
  });

  it('reads the detail with photos, timeline and the 19.3 extra fields', async () => {
    mockApi({ 'GET /parking/violations/301': ok(violationDetailRaw({ resolutionNote: 'Moved' })) });
    const d = await svc.detail(301);
    expect(d.photos).toEqual([
      { fileId: 901, url: 'https://files.test/901' },
      { fileId: 902, url: null },
    ]);
    expect(d.timeline[0]!.label).toBe('Reported');
    expect(d.resolutionNote).toBe('Moved');
    expect(d.note).toBe('Blue sedan');
  });

  it('records with an Idempotency-Key and reads `merged`', async () => {
    const api = mockApi({ 'POST /parking/violations': ok(createdRaw({ merged: true })) });
    const r = await svc.create({ violationType: 'WRONG_SLOT', slotId: 45, photoFileIds: [55] });
    expect(r.merged).toBe(true);
    expect(lastHeaders(api)['Idempotency-Key']).toBeTruthy();
    expect(api.last('POST', '/parking/violations')!.body).toEqual({
      violationType: 'WRONG_SLOT',
      slotId: 45,
      photoFileIds: [55],
    });
  });

  it('fines with an Idempotency-Key and the exact body', async () => {
    const api = mockApi({
      'POST /parking/violations/301/fine': ok({
        id: 301,
        violationNo: 'PVL/2026-27/000012',
        finePaise: 50000,
        ruleViolationId: 7710,
        fineLeviedAt: new Date().toISOString(),
        version: 5,
      }),
    });
    const r = await svc.fine(301, { version: 4, finePaise: 50000, description: 'Wrong slot again' });
    expect(r.ruleViolationId).toBe(7710);
    expect(lastHeaders(api)['Idempotency-Key']).toBeTruthy();
    expect(api.last('POST', '/parking/violations/301/fine')!.body).toEqual({
      version: 4,
      finePaise: 50000,
      description: 'Wrong slot again',
    });
  });

  it('sends identify, resolve and dismiss without an Idempotency-Key', async () => {
    const api = mockApi({
      'POST /parking/violations/301/identify': ok(violationRaw()),
      'POST /parking/violations/301/resolve': ok(violationRaw({ status: 'RESOLVED' })),
      'POST /parking/violations/301/dismiss': ok(violationRaw({ status: 'DISMISSED' })),
    });
    await svc.identify(301, { version: 2, regNo: 'MH14XY9999' });
    expect(lastHeaders(api)['Idempotency-Key']).toBeUndefined();
    await svc.resolve(301, { version: 2, isConfirmed: false, resolutionNote: null });
    expect(api.last('POST', '/parking/violations/301/resolve')!.body).toEqual({
      version: 2,
      isConfirmed: false,
      resolutionNote: null,
    });
    await svc.dismiss(301, { version: 2, reason: 'Not a violation' });
    expect(api.last('POST', '/parking/violations/301/dismiss')!.body).toEqual({
      version: 2,
      reason: 'Not a violation',
    });
  });

  it('reads offenders and the default fine from module 08 settings', async () => {
    const api = mockApi({
      'GET /parking/violations/offenders': ok([offenderRaw()], 'OK', { pagination: pageOf([1]) }),
      'GET /society/settings': [ok([{ key: 'parking.defaultFinePaise', value: 75000 }]), ok([])],
    });
    const r = await svc.offenders({ windowDays: 30 });
    expect(r.items[0]!.confirmedCount).toBe(4);
    expect(lastUrl(api).searchParams.get('windowDays')).toBe('30');
    expect(await svc.defaultFinePaise()).toBe(75000);
    expect(lastUrl(api).searchParams.get('namespace')).toBe('parking');
    expect(await svc.defaultFinePaise()).toBe(DEFAULT_FINE_PAISE);
  });
});

describe('resident and gate violation calls (8.22, 8.26)', () => {
  it('reports with the flat and Idempotency-Key; acknowledges and resolves with the version', async () => {
    const api = mockApi({
      'POST /me/parking/violations': ok(createdRaw()),
      'POST /me/parking/violations/401/acknowledge': ok(againstRaw({ status: 'ACKNOWLEDGED' })),
      'POST /me/parking/violations/301/resolve': ok(violationRaw({ status: 'RESOLVED' })),
    });
    await meViol.report({
      unitId: 7,
      violationType: 'BLOCKING',
      locationText: 'My slot B1-045',
      photoFileIds: [55],
    });
    expect(lastHeaders(api)['Idempotency-Key']).toBeTruthy();
    expect(api.last('POST', '/me/parking/violations')!.body).toMatchObject({
      unitId: 7,
      violationType: 'BLOCKING',
    });
    await meViol.acknowledge(401, 3);
    expect(api.last('POST', '/me/parking/violations/401/acknowledge')!.body).toEqual({ version: 3 });
    await meViol.resolve(301, { version: 2 });
    expect(api.last('POST', '/me/parking/violations/301/resolve')!.body).toEqual({ version: 2 });
  });

  it('reads the flats with slot ids and codes from /me/parking', async () => {
    mockApi({
      'GET /me/parking': ok({
        units: [
          {
            unitId: 7,
            unitLabel: 'A-0101',
            slots: [
              { allotmentId: 1, slotId: 45, slotCode: 'B1-045' },
              { allotmentId: 2, slotCode: 'B1-046' },
            ],
            vehicles: [],
          },
        ],
      }),
    });
    expect(await meViol.myFlats()).toEqual([
      {
        unitId: 7,
        unitLabel: 'A-0101',
        slots: [
          { slotId: 45, slotCode: 'B1-045' },
          { slotId: null, slotCode: 'B1-046' },
        ],
      },
    ]);
  });

  it('lists open violations for the gate with type, sort and page', async () => {
    const api = mockApi({
      'GET /gate/parking/violations': ok(
        [
          {
            id: 9,
            violationNo: 'PVL/2026-27/000009',
            violationType: 'WRONG_SLOT',
            status: 'ESCALATED',
            regNo: 'MH12AB1234',
            regNoDisplay: 'MH 12 AB 1234',
            slotCode: 'B1-045',
            location: 'Tower A / Basement 1',
            locationText: null,
            offenderUnitLabel: 'C-0704',
            createdAt: '2026-12-01T05:00:00.000Z',
            escalatedAt: '2026-12-01T07:00:00.000Z',
            version: 3,
          },
        ],
        'OK',
        { pagination: { page: 1, limit: 20, total: 1, totalPages: 1 } },
      ),
    });
    const r = await gateViol.list({ violationType: 'WRONG_SLOT', sortOrder: 'asc', page: 1, limit: 20 });
    const u = new URL(String(api.fn.mock.calls[0][0]));
    expect(u.searchParams.get('violationType')).toBe('WRONG_SLOT');
    expect(u.searchParams.get('sortOrder')).toBe('asc');
    expect(r.pagination?.total).toBe(1);
    expect(r.items[0]).toEqual({
      id: 9,
      violationNo: 'PVL/2026-27/000009',
      violationType: 'WRONG_SLOT',
      status: 'ESCALATED',
      regNo: 'MH12AB1234',
      regNoDisplay: 'MH 12 AB 1234',
      slotCode: 'B1-045',
      location: 'Tower A / Basement 1',
      locationText: null,
      offenderUnitLabel: 'C-0704',
      createdAt: '2026-12-01T05:00:00.000Z',
      escalatedAt: '2026-12-01T07:00:00.000Z',
      version: 3,
    });
  });

  it('gate reports with Idempotency-Key and resolves through the gate route', async () => {
    const api = mockApi({
      'POST /gate/parking/violations': ok(createdRaw({ status: 'OPEN', offenderUnitLabel: null })),
      'POST /gate/parking/violations/310/resolve': ok(violationRaw({ id: 310, status: 'RESOLVED' })),
    });
    const r = await gateViol.report({
      violationType: 'NO_PARKING_ZONE',
      locationText: 'Gate 2',
      photoFileIds: [55],
    });
    expect(r.offenderUnitLabel).toBeNull();
    expect(lastHeaders(api)['Idempotency-Key']).toBeTruthy();
    await gateViol.resolve(310, { version: 1 });
    expect(api.last('POST', '/gate/parking/violations/310/resolve')!.body).toEqual({ version: 1 });
  });
});

describe('guest parking calls (8.21, 8.24, 8.25)', () => {
  it('admin list, check-out and summary', async () => {
    const api = mockApi({
      'GET /parking/guest-sessions': ok([guestRaw()], 'OK', { pagination: pageOf([1]) }),
      'POST /parking/guest-sessions/9188/check-out': ok(
        guestRaw({ status: 'ENDED', oneTimeChargePaise: 10000 }),
      ),
      'GET /parking/summary': ok({ total: 90, guest: { total: 6, occupied: 2 } }),
    });
    const r = await guest.list({ status: ['ACTIVE'], sortBy: 'guestEndsAt' });
    expect(r.items[0]!.guestRegNo).toBe('GJ01CD5678');
    expect(lastUrl(api).searchParams.get('status')).toBe('ACTIVE');
    const out = await guest.checkOut(9188, 2);
    expect(out.oneTimeChargePaise).toBe(10000);
    expect(api.last('POST', '/parking/guest-sessions/9188/check-out')!.body).toEqual({ version: 2 });
    expect(await guest.summary()).toEqual({ total: 6, occupied: 2 });
  });

  it('resident booking answers a GuestSession with guestRegNo; cancel sends the version', async () => {
    const api = mockApi({
      'POST /me/parking/guest-bookings': ok(guestRaw({ status: 'SCHEDULED' })),
      'POST /me/parking/guest-bookings/9188/cancel': ok(guestRaw({ status: 'CANCELLED' })),
      'GET /me/parking/guest-bookings': ok([], 'OK', { pagination: pageOf([]) }),
    });
    const body = {
      unitId: 7,
      guestName: 'Kunal',
      startsAt: '2026-12-03T12:30:00.000Z',
      endsAt: '2026-12-03T16:30:00.000Z',
    };
    const g = await meGuest.book(body);
    expect(g.guestRegNo).toBe('GJ01CD5678');
    expect(lastHeaders(api)['Idempotency-Key']).toBeTruthy();
    expect(api.last('POST', '/me/parking/guest-bookings')!.body).toEqual(body);
    await meGuest.cancel(9188, 2);
    expect(api.last('POST', '/me/parking/guest-bookings/9188/cancel')!.body).toEqual({ version: 2 });
    await meGuest.list({ status: ['SCHEDULED'] });
    expect(lastUrl(api).searchParams.get('status')).toBe('SCHEDULED');
  });

  it('gate board, check-in with vehicleClass, check-out without a version and the inside visitors', async () => {
    const api = mockApi({
      'GET /gate/parking/guest-slots': ok(boardRaw()),
      'POST /gate/parking/guest-sessions': ok(guestRaw()),
      'POST /gate/parking/guest-sessions/9188/check-out': ok(guestRaw({ status: 'ENDED' })),
      'GET /gate/visitors/entries': ok([insideEntryRaw()], 'OK', { pagination: pageOf([1]) }),
    });
    const b = await gateGuest.board('TWO_WHEELER', true);
    expect(b.active[0]!.overstay).toBe(true);
    expect(lastUrl(api).searchParams.get('vehicleClass')).toBe('TWO_WHEELER');
    expect(lastHeaders(api)['X-User-Activity']).toBe('0');
    await gateGuest.checkIn({
      visitorEntryId: 5001,
      hostUnitId: 77,
      regNo: 'GJ01CD5678',
      guestName: 'Kunal Mehta',
      vehicleClass: 'TWO_WHEELER',
    });
    expect(lastHeaders(api)['Idempotency-Key']).toBeTruthy();
    expect(api.last('POST', '/gate/parking/guest-sessions')!.body).toMatchObject({
      vehicleClass: 'TWO_WHEELER',
    });
    await gateGuest.checkOut(9188);
    expect(api.last('POST', '/gate/parking/guest-sessions/9188/check-out')!.body).toEqual({});
    const inside = await gateGuest.inside('Ku');
    expect(inside[0]).toEqual({
      id: 5001,
      visitorName: 'Kunal Mehta',
      unitId: 77,
      unitLabel: 'B-0402',
      vehicleNumber: 'GJ01CD5678',
    });
    expect(lastUrl(api).searchParams.get('status')).toBe('INSIDE');
    expect(JSON.stringify(inside)).not.toContain('98XXXXX111');
  });
});
