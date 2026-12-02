import { beforeEach, describe, expect, it } from 'vitest';
import { err, mockApi, ok, resetAll } from '@/test/helpers';
import {
  allotmentDetailRaw,
  allotmentRaw,
  freeSlotRaw,
  pageOf,
  settingsRaw,
  slotDetailRaw,
  slotRaw,
} from '@/test/parkingSlotsFixtures';
import { ApiError } from '@/lib/apiClient';
import { conflictOf, mapAllotmentDetail, mapSlot, mapSlotDetail } from './parking.slots.mappers';
import { parkingSlotsService, toQuery, SLOT_LIST_KEYS } from './parking.slots';
import {
  bulkBody,
  bulkErrors,
  emptyBulkForm,
  emptySlotForm,
  formFromSlot,
  parseRows,
  rangeCodes,
  slotBody,
  slotFormErrors,
  slotPatchBody,
} from '@/components/parking/slots/slotForm';
import {
  allotBody,
  allotErrors,
  emptyAllotForm,
  visibleClash,
} from '@/components/parking/allotments/allotmentForm';
import {
  PARKING_SETTING_DEFS,
  PARKING_SETTING_GROUPS,
  draftOf,
  parseDraft,
} from '@/components/parking/settings/parkingSettings';
import { adhocGap } from '@/components/parking/allotments/ChargesCheck';
import { parkingError, rupeesToPaise } from '@/components/parking/format';

beforeEach(() => resetAll());

const url = (fn: ReturnType<typeof mockApi>['fn'], i = 0) => new URL(String(fn.mock.calls[i]![0]));

describe('mappers (README response contract)', () => {
  it('maps a slot item; EV and map fields stay absent when the plan leaves them out', () => {
    const s = mapSlot(slotRaw());
    expect(s).toMatchObject({
      id: 701,
      slotCode: 'B1-045',
      location: { id: 77, pathLabel: 'Tower A / Basement 1' },
      current: {
        allotmentId: 9101,
        tenure: 'SOCIETY_ALLOTTED',
        unitLabel: 'A-1203',
        toDate: null,
        user: null,
      },
    });
    expect('evChargerType' in s).toBe(false);
    expect('mapX' in s).toBe(false);
    const p = mapSlot(
      slotRaw({
        isEvCharging: true,
        evChargerType: 'AC_TYPE2',
        evRatedKw: '7.4',
        evMeterId: null,
        mapX: 1200,
        mapY: null,
      }),
    );
    expect(p).toMatchObject({ evChargerType: 'AC_TYPE2', evRatedKw: '7.4', mapX: 1200, mapY: null });
  });

  it('maps the slot detail with history, offer and the rented user', () => {
    const d = mapSlotDetail(
      slotDetailRaw({
        offer: { waitlistId: 3, unitLabel: 'B-201', offerExpiresAt: '2026-11-20T10:00:00.000Z' },
        current: {
          ...slotRaw().current,
          user: { allotmentId: 9200, unitLabel: 'C-101', toDate: '2026-12-31' },
        },
      }),
    );
    expect(d.notes).toBe('Near the lift');
    expect(d.allotments[0]).toMatchObject({ unitLabel: 'A-1203', status: 'ACTIVE' });
    expect(d.offer?.unitLabel).toBe('B-201');
    expect(d.current?.user).toEqual({ allotmentId: 9200, unitLabel: 'C-101', toDate: '2026-12-31' });
  });

  it('maps the allotment detail with invoices and reads the conflict of errors[0]', () => {
    const a = mapAllotmentDetail(allotmentDetailRaw({ previous: { id: 9000, unitLabel: 'A-1101' } }));
    expect(a.invoices).toEqual([
      { invoiceId: 501, invoiceNo: 'INV-2026-0501', totalPaise: 25000, status: 'ISSUED' },
    ]);
    expect(a.previous).toEqual({ id: 9000, unitLabel: 'A-1101' });
    expect(
      conflictOf([
        { field: 'slotId', message: 'x', unitLabel: 'A-1203', fromDate: '2026-11-01', toDate: null },
      ]),
    ).toEqual({
      unitLabel: 'A-1203',
      fromDate: '2026-11-01',
      toDate: null,
    });
    expect(conflictOf([])).toBeNull();
  });
});

describe('service', () => {
  it('sends lists as comma lists and keeps only known keys', async () => {
    const api = mockApi({ 'GET /parking/slots': { ...ok([slotRaw(), freeSlotRaw()]), extra: pageOf(2) } });
    const r = await parkingSlotsService.slots({
      status: ['ACTIVE', 'OUT_OF_SERVICE'],
      allotted: false,
      offerable: true,
      q: 'b',
      ...({ bogus: 1 } as object),
    });
    expect(r.items).toHaveLength(2);
    expect(r.items.map(i => i.onOffer)).toEqual([false, false]);
    expect(r.total).toBe(2);
    const q = url(api.fn).searchParams;
    expect(q.get('status')).toBe('ACTIVE,OUT_OF_SERVICE');
    expect(q.get('allotted')).toBe('false');
    expect(q.get('offerable')).toBe('true');
    expect(q.get('q')).toBe('b');
    expect(q.has('bogus')).toBe(false);
    expect(toQuery({ status: [], q: ' ' }, SLOT_LIST_KEYS)).toEqual({});
  });

  it('creates with an Idempotency-Key and deletes with ?version=', async () => {
    const api = mockApi({
      'POST /parking/slots': ok(slotRaw()),
      'DELETE /parking/slots/702': ok({ id: 702, deleted: true }),
    });
    await parkingSlotsService.createSlot({
      slotCode: 'B1-045',
      structureType: 'BASEMENT',
      vehicleClass: 'FOUR_WHEELER',
    });
    const headers = new Headers((api.fn.mock.calls[0]![1] as RequestInit).headers);
    expect(headers.get('Idempotency-Key')).toBeTruthy();
    expect(await parkingSlotsService.deleteSlot(702, 1)).toEqual({ id: 702, deleted: true });
    expect(url(api.fn, 1).searchParams.get('version')).toBe('1');
  });

  it('allots and returns the raised invoices; a 409 carries the holder', async () => {
    mockApi({
      'POST /parking/allotments': [
        ok({ ...allotmentRaw(), invoices: [{ invoiceId: 501, invoiceNo: 'INV-1', totalPaise: 25000 }] }),
        err(409, 'SLOT_ALREADY_ALLOTTED', [
          { field: 'slotId', message: 'taken', unitLabel: 'A-1203', fromDate: '2026-11-01', toDate: null },
        ]),
      ],
    });
    const body = { slotId: 701, unitId: 101, tenure: 'SOCIETY_ALLOTTED' as const, fromDate: '2026-11-16' };
    const r = await parkingSlotsService.allot(body);
    expect(r.invoices[0]!.totalPaise).toBe(25000);
    const e = await parkingSlotsService.allot(body).catch(x => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(conflictOf((e as ApiError).errors)?.unitLabel).toBe('A-1203');
  });

  it('reads and saves the parking namespace of module 08', async () => {
    const api = mockApi({
      'GET /society/settings': ok(settingsRaw()),
      'PATCH /society/settings': ok([{ ...settingsRaw()[0]!, value: 3, version: 2 }]),
    });
    expect(await parkingSlotsService.settings()).toHaveLength(28);
    expect(url(api.fn).searchParams.get('namespace')).toBe('parking');
    const saved = await parkingSlotsService.saveSettings([
      { key: 'parking.maxFourWheelersPerUnit', value: 3, version: 1 },
    ]);
    expect(saved[0]!.version).toBe(2);
    expect(api.last('PATCH', '/society/settings')!.body).toEqual({
      changes: [{ key: 'parking.maxFourWheelersPerUnit', value: 3, version: 1 }],
    });
  });

  it('words SLOT_CODE_EXISTS with every clashing code', () => {
    const e = new ApiError(409, 'SLOT_CODE_EXISTS', 'x', [
      { field: 'slotCode', message: 'B1-001', slotCode: 'B1-001' },
      { field: 'slotCode', message: 'B1-002', slotCode: 'B1-002' },
    ]);
    expect(parkingError(e)).toBe('These codes are already used: B1-001, B1-002.');
  });
});

describe('slot form (BR-19-1 to BR-19-9)', () => {
  const std = { ev: false, map: false };
  it('checks the code and covered default, and sends no Premium fields on Standard', () => {
    const f = { ...emptySlotForm(), slotCode: ' b1-001 ', structureType: 'OPEN' as const };
    expect(slotFormErrors(f, std)).toEqual({});
    const b = slotBody(f, std);
    expect(b).toMatchObject({ slotCode: 'B1-001', isCovered: false, slotUsage: 'RESIDENT' });
    expect('isEvCharging' in b).toBe(false);
    expect('mapX' in b).toBe(false);
    expect(slotFormErrors({ ...f, slotCode: '-AB' }, std).slotCode).toBeTruthy();
    expect(slotFormErrors({ ...f, slotCode: 'A'.repeat(21) }, std).slotCode).toBeTruthy();
  });

  it('needs a charger type for EV and both map positions', () => {
    const plan = { ev: true, map: true };
    const e = slotFormErrors(
      { ...emptySlotForm(), slotCode: 'EV-1', isEvCharging: true, evRatedKw: '70', mapX: '5' },
      plan,
    );
    expect(e.evChargerType).toBeTruthy();
    expect(e.evRatedKw).toBeTruthy();
    expect(e.mapX).toBeTruthy();
  });

  it('patches only changed fields with the version', () => {
    const s = mapSlotDetail(slotDetailRaw());
    const f = formFromSlot(s);
    expect(slotPatchBody(s, f, std)).toBeNull();
    expect(slotPatchBody(s, { ...f, levelLabel: 'B2' }, std)).toEqual({ levelLabel: 'B2', version: 3 });
  });

  it('builds a range and parses pasted rows', () => {
    expect(rangeCodes('b1-', 1, 3, 3)).toEqual(['B1-001', 'B1-002', 'B1-003']);
    const f = { ...emptyBulkForm(), prefix: 'B1-', from: '1', to: '120' };
    expect(bulkErrors(f)).toEqual({});
    expect(bulkBody(f)).toMatchObject({
      range: { prefix: 'B1-', from: 1, to: 120, padding: 3 },
      structureType: 'BASEMENT',
      vehicleClass: 'FOUR_WHEELER',
    });
    expect(bulkErrors({ ...f, to: '600' }).to).toBeTruthy();
    const rows = {
      ...emptyBulkForm(),
      mode: 'rows' as const,
      rowsText: 'S-01\tSTILT\ttwo wheeler\nS-02\nS-01',
    };
    expect(parseRows(rows.rowsText, rows).rows[0]).toMatchObject({
      slotCode: 'S-01',
      structureType: 'STILT',
      vehicleClass: 'TWO_WHEELER',
    });
    expect(bulkErrors(rows).rowsText).toMatch(/S-01/);
    expect(bulkErrors({ ...rows, rowsText: 'S-01, ROOF' }).rowsText).toMatch(/unknown structure/);
  });
});

describe('allot form (BR-19-10 to BR-19-14, BR-19-19)', () => {
  const today = '2026-11-16';
  const plan = { charges: true, rental: false };
  const slot = mapSlot(freeSlotRaw());
  const unit = { id: 101, label: 'A-1203' };

  it('requires slot, flat and a document for an owned slot unless migrating', () => {
    const f = emptyAllotForm(today);
    expect(Object.keys(allotErrors(f, today, plan))).toEqual(expect.arrayContaining(['slotId', 'unitId']));
    const owned = { ...emptyAllotForm(today, slot), unit, tenure: 'OWNED' as const };
    expect(allotErrors(owned, today, plan).documentFileId).toBeTruthy();
    expect(allotErrors({ ...owned, migration: true }, today, plan)).toEqual({});
    expect(allotBody({ ...owned, migration: true }, plan).source).toBe('MIGRATION');
  });

  it('checks the date window, charges and RENTED on Standard', () => {
    const f = { ...emptyAllotForm(today, slot), unit };
    expect(allotErrors({ ...f, fromDate: '2028-01-01' }, today, plan).fromDate).toBeTruthy();
    expect(allotErrors({ ...f, toDate: '2026-11-01' }, today, plan).toDate).toBeTruthy();
    expect(
      allotErrors({ ...f, chargeMode: 'MONTHLY_ADHOC', monthly: '0' }, today, plan).monthly,
    ).toBeTruthy();
    expect(allotErrors({ ...f, tenure: 'RENTED' }, today, plan).tenure).toMatch(/plan/);
    expect(
      allotBody({ ...f, chargeMode: 'MONTHLY_ADHOC', monthly: '500', oneTime: '250' }, plan),
    ).toMatchObject({
      chargeMode: 'MONTHLY_ADHOC',
      monthlyChargePaise: 50000,
      oneTimeChargePaise: 25000,
    });
    expect('chargeMode' in allotBody(f, { charges: false, rental: false })).toBe(false);
  });

  it('needs a reason on a differently-abled slot and links a rental to the holder', () => {
    const da = mapSlot(freeSlotRaw({ slotUsage: 'DIFFERENTLY_ABLED' }));
    expect(allotErrors({ ...emptyAllotForm(today, da), unit }, today, plan).reason).toBeTruthy();
    const held = mapSlot(slotRaw());
    const rent = {
      ...emptyAllotForm(today, held),
      unit: { id: 102, label: 'A-1204' },
      tenure: 'RENTED' as const,
    };
    expect(allotErrors(rent, today, { charges: true, rental: true })).toEqual({});
    expect(allotBody(rent, plan).parentAllotmentId).toBe(9101);
  });

  it('shows the holder that overlaps before sending', () => {
    const held = mapSlot(slotRaw());
    expect(visibleClash({ ...emptyAllotForm(today, held), unit })).toEqual({
      unitLabel: 'A-1203',
      fromDate: '2026-11-01',
      toDate: null,
    });
    const ending = mapSlot(slotRaw({ current: { ...slotRaw().current, toDate: '2026-11-30' } }));
    expect(visibleClash({ ...emptyAllotForm(today, ending), fromDate: '2026-12-01' })).toBeNull();
  });
});

describe('settings (7.7) and charges check (8.10)', () => {
  it('groups exactly the 28 keys', () => {
    expect(PARKING_SETTING_DEFS).toHaveLength(28);
    expect(new Set(PARKING_SETTING_DEFS.map(d => d.key)).size).toBe(28);
    expect(PARKING_SETTING_GROUPS.map(g => g.title)).toEqual([
      'Vehicles',
      'Charges',
      'Guest parking',
      'Stickers',
      'Violations',
      'Waitlist',
    ]);
    const keys = settingsRaw()
      .map(r => r.key)
      .sort();
    expect(PARKING_SETTING_DEFS.map(d => d.key).sort()).toEqual(keys);
  });

  it('turns rupees into paise and checks the limits', () => {
    const fine = PARKING_SETTING_DEFS.find(d => d.key === 'parking.defaultFinePaise')!;
    expect(draftOf(fine, 50000)).toBe('500');
    expect(parseDraft(fine, '499.50')).toEqual({ value: 49950 });
    expect(parseDraft(fine, '0.5').error).toBeTruthy();
    const max = PARKING_SETTING_DEFS.find(d => d.key === 'parking.maxFourWheelersPerUnit')!;
    expect(parseDraft(max, '11').error).toBe('From 1 to 10.');
    expect(parseDraft(max, '4')).toEqual({ value: 4 });
    expect(rupeesToPaise('1,000')).toBe(100000);
    expect(rupeesToPaise('1.234')).toBeNull();
  });

  it('flags monthly invoices not raised yet', () => {
    expect(
      adhocGap({
        unitId: 1,
        unitLabel: 'A',
        allotments: [
          { allotmentId: 1, slotCode: 'X', chargeMode: 'MONTHLY_ADHOC', monthlyChargePaise: 30000 },
        ],
        expectedPaise: 30000,
        adhocInvoicedPaise: 0,
      }),
    ).toBe(30000);
  });
});
