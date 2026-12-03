import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, ok, resetAll } from '@/test/helpers';
import { allotment, draw, meUnit, slot, vehicleWrite, waitlistItem } from '@/test/parkingMeFixtures';
import { ApiError } from '@/lib/apiClient';
import { parkingMeService, parkingWaitlistService } from './parking.me';
import { drawKeyOf, drawSlotProblems, mapDraw, mapMeParking } from './parking.meMappers';

beforeEach(resetAll);

const urlOf = (fn: ReturnType<typeof mockApi>['fn'], i = 0) => String(fn.mock.calls[i][0]);
const headersOf = (fn: ReturnType<typeof mockApi>['fn'], i = 0) =>
  new Headers((fn.mock.calls[i] as unknown as [string, RequestInit])[1]?.headers);

describe('parking FE-D mappers', () => {
  it('turns a draw ref into its URL key', () => {
    expect(drawKeyOf('PLO/2026-27/000001')).toBe('PLO-2026-27-000001');
  });

  it('maps a draw and orders entries by rank', () => {
    const d = mapDraw(draw());
    expect(d.entries.map(e => e.rank)).toEqual([1, 2, 3]);
    expect(d.entries[0]).toEqual({
      entryId: 4105,
      unitLabel: 'C-0704',
      priorityGroup: 'NO_SLOT',
      drawHash: '0'.repeat(64),
      rank: 1,
      slotCode: 'B2-010',
    });
    expect(d.drawnBy).toEqual({ id: 21, name: 'Meera Iyer' });
    expect(mapDraw({ ...draw(), drawKey: undefined }).drawKey).toBe('PLO-2026-27-000001');
  });

  it('keeps omitted plan parts of /me/parking as null (never 402)', () => {
    const [u] = mapMeParking({
      units: [{ unitId: 1, unitLabel: 'B-0402', slots: [], vehicles: [] }],
    });
    expect(u).toMatchObject({
      limits: null,
      waitlist: null,
      guestBookings: null,
      openViolationsAgainstUnit: null,
      recentDraws: null,
    });
    const [full] = mapMeParking({ units: [meUnit({ waitlist: [waitlistItem()] })] });
    expect(full.limits).toEqual({
      FOUR_WHEELER: { limit: 2, current: 1 },
      TWO_WHEELER: { limit: 3, current: 0 },
    });
    expect(full.waitlist?.[0].queuePosition).toBe(1);
    expect(full.slots[0]).toMatchObject({
      slotCode: 'B1-045',
      isEvCharging: true,
      monthlyChargePaise: 50000,
    });
  });

  it('reads DRAW_SLOTS_INVALID errors[] items', () => {
    const e = new ApiError(422, 'DRAW_SLOTS_INVALID', 'Some slots cannot be drawn', [
      { field: 'slotIds', message: 'SLOT_ON_OFFER', slotId: 502, slotCode: 'B2-011' },
      { field: 'slotIds', message: 'SLOT_NOT_FOUND', slotId: 999 },
    ]);
    expect(drawSlotProblems(e)).toEqual([
      { slotId: 502, slotCode: 'B2-011', reason: 'SLOT_ON_OFFER' },
      { slotId: 999, slotCode: null, reason: 'SLOT_NOT_FOUND' },
    ]);
    expect(drawSlotProblems(new ApiError(409, 'STALE_VERSION', 'x'))).toEqual([]);
  });
});

describe('parking FE-D calls', () => {
  it('maps recentDraws of /me/parking (key from the ref when missing)', () => {
    const [u] = mapMeParking({
      units: [
        meUnit({
          recentDraws: [
            {
              entryId: 7,
              vehicleClass: 'TWO_WHEELER',
              drawRef: 'PLO/2026-27/000004',
              drawStatus: 'CONFIRMED',
            },
          ],
        }),
      ],
    });
    expect(u.recentDraws).toEqual([
      {
        entryId: 7,
        vehicleClass: 'TWO_WHEELER',
        drawRef: 'PLO/2026-27/000004',
        drawKey: 'PLO-2026-27-000004',
        drawStatus: 'CONFIRMED',
        drawRank: null,
        allotmentId: null,
        closedAt: null,
      },
    ]);
  });

  it('lists draws with class, comma status list and page; maps the summary', async () => {
    const head: Record<string, unknown> = { ...draw() };
    delete head.entries;
    const api = mockApi({
      'GET /parking/waitlist/draws': ok(
        [
          {
            ...head,
            vehicleClass: 'FOUR_WHEELER',
            drawnAt: '2026-11-14T10:30:00.000Z',
            decidedAt: null,
            decidedBy: null,
            entryCount: 3,
            slotCount: 2,
          },
        ],
        'OK',
        { pagination: { page: 2, limit: 20, total: 21, totalPages: 2 } },
      ),
    });
    const r = await parkingWaitlistService.draws({
      vehicleClass: 'FOUR_WHEELER',
      status: ['PENDING', 'REJECTED'],
      page: 2,
      limit: 20,
    });
    const u = new URL(urlOf(api.fn));
    expect(u.searchParams.get('status')).toBe('PENDING,REJECTED');
    expect(u.searchParams.get('page')).toBe('2');
    expect(r.pagination?.totalPages).toBe(2);
    expect(r.items[0]).toMatchObject({
      drawKey: 'PLO-2026-27-000001',
      drawStatus: 'PENDING',
      drawnBy: { id: 21, name: 'Meera Iyer' },
      entryCount: 3,
      slotCount: 2,
      decidedBy: null,
    });
    expect('entries' in r.items[0]).toBe(false);
    await parkingWaitlistService.draws({ status: [] });
    expect(new URL(urlOf(api.fn, 1)).searchParams.has('status')).toBe(false);
  });

  it('lists the waitlist with a comma status list', async () => {
    const api = mockApi({
      'GET /parking/waitlist': ok([waitlistItem()], 'OK', {
        pagination: { page: 1, limit: 100, total: 1, totalPages: 1 },
      }),
    });
    const r = await parkingWaitlistService.list({
      vehicleClass: 'FOUR_WHEELER',
      status: ['WAITING', 'OFFERED'],
      limit: 100,
    });
    expect(r.items[0].unitLabel).toBe('A-1203');
    expect(urlOf(api.fn)).toContain('status=WAITING%2COFFERED');
    expect(urlOf(api.fn)).toContain('vehicleClass=FOUR_WHEELER');
  });

  it('accept answers the item and the allotment, with an idempotency key', async () => {
    const api = mockApi({
      'POST /me/parking/waitlist/4101/accept': ok({
        ...waitlistItem({ status: 'ALLOTTED', queuePosition: null }),
        allotment: allotment(),
      }),
    });
    const r = await parkingMeService.accept(4101, { version: 2 });
    expect(r.item.status).toBe('ALLOTTED');
    expect(r.allotment?.slot.slotCode).toBe('B2-010');
    expect(api.last('POST', '/me/parking/waitlist/4101/accept')?.body).toEqual({ version: 2 });
    expect(headersOf(api.fn).get('Idempotency-Key')).toBeTruthy();
  });

  it('runs, reads, confirms and rejects a draw by its key', async () => {
    const api = mockApi({
      'POST /parking/waitlist/draws': ok(draw()),
      'GET /parking/waitlist/draws/PLO-2026-27-000001': ok(draw()),
      'POST /parking/waitlist/draws/PLO-2026-27-000001/confirm': ok(draw({ drawStatus: 'CONFIRMED' })),
      'POST /parking/waitlist/draws/PLO-2026-27-000001/reject': ok(draw({ drawStatus: 'REJECTED' })),
    });
    await parkingWaitlistService.runDraw({
      vehicleClass: 'FOUR_WHEELER',
      slotIds: [501, 502],
      seedText: 'Sensex 77,412.35',
    });
    expect(headersOf(api.fn).get('Idempotency-Key')).toBeTruthy();
    expect((await parkingWaitlistService.draw('PLO-2026-27-000001')).drawStatus).toBe('PENDING');
    expect((await parkingWaitlistService.confirmDraw('PLO-2026-27-000001')).drawStatus).toBe('CONFIRMED');
    expect(api.last('POST', '/parking/waitlist/draws/PLO-2026-27-000001/confirm')?.body).toEqual({
      confirm: true,
    });
    await parkingWaitlistService.rejectDraw('PLO-2026-27-000001', 'Wrong seed used');
    expect(api.last('POST', '/parking/waitlist/draws/PLO-2026-27-000001/reject')?.body).toEqual({
      reason: 'Wrong seed used',
    });
  });

  it('confirm retries once after the step-up', async () => {
    const { configureApiClient } = await import('@/lib/apiClient');
    const stepUp = vi.fn(async () => true);
    configureApiClient({ stepUp });
    mockApi({
      'POST /parking/waitlist/draws/PLO-2026-27-000001/confirm': [
        err(401, 'REAUTH_REQUIRED'),
        ok(draw({ drawStatus: 'CONFIRMED' })),
      ],
    });
    const d = await parkingWaitlistService.confirmDraw('PLO-2026-27-000001');
    expect(stepUp).toHaveBeenCalledOnce();
    expect(d.drawStatus).toBe('CONFIRMED');
  });

  it('asks only offerable resident slots of the class (no holder, not on offer)', async () => {
    const api = mockApi({ 'GET /parking/slots': ok([slot(501, 'B2-010')]) });
    const r = await parkingWaitlistService.freeSlots('FOUR_WHEELER');
    expect(r[0]).toMatchObject({ id: 501, slotCode: 'B2-010', locationLabel: 'Tower A / Basement 2' });
    const u = urlOf(api.fn);
    for (const q of ['status=ACTIVE', 'slotUsage=RESIDENT', 'offerable=true', 'vehicleClass=FOUR_WHEELER'])
      expect(u).toContain(q);
    expect(u).not.toContain('allotted=');
  });

  it('adds and removes a vehicle; maps the write warnings', async () => {
    const api = mockApi({
      'POST /me/vehicles': ok(vehicleWrite({ warnings: ['INSURANCE_EXPIRED', 'BOGUS'] })),
      'DELETE /me/vehicles/3302': ok(vehicleWrite({ status: 'INACTIVE', version: 2 })),
    });
    const v = await parkingMeService.addVehicle({
      unitId: 101,
      regNo: 'MH14XY9999',
      vehicleClass: 'FOUR_WHEELER',
    });
    expect(v.warnings).toEqual(['INSURANCE_EXPIRED']);
    expect(v.unitLabel).toBe('A-1203');
    await parkingMeService.removeVehicle(3302, 1);
    expect(urlOf(api.fn, 1)).toContain('/me/vehicles/3302?version=1');
  });

  it('reads the resident draw view', async () => {
    mockApi({
      'GET /me/parking/draws/PLO-2026-27-000001': ok(
        draw({
          entries: [
            {
              entryId: 4105,
              unitLabel: 'X-XXXX',
              priorityGroup: 'NO_SLOT',
              drawHash: 'a'.repeat(64),
              rank: 1,
              slotCode: 'B2-010',
            },
            {
              entryId: 4101,
              unitLabel: 'A-1203',
              priorityGroup: 'ADDITIONAL',
              drawHash: 'b'.repeat(64),
              rank: 2,
              slotCode: null,
            },
          ],
        }),
      ),
    });
    const d = await parkingMeService.draw('PLO-2026-27-000001');
    expect(d.entries.map(e => e.unitLabel)).toEqual(['X-XXXX', 'A-1203']);
  });
});
