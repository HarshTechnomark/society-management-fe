import { describe, expect, it } from 'vitest';
import type { OutboxView } from '@/lib/gate/engine.types';
import type { VehicleCacheItem } from '@/lib/gate/engine/net';
import {
  addCourierUse,
  allowedDirections,
  amenityToken,
  courierTiles,
  DEFAULT_COURIERS,
  dueBackAt,
  insideState,
  isCollectCode,
  mergeKeys,
  mergeParcels,
  normaliseBookingNo,
  normaliseKeyTag,
  normaliseMoveCode,
  normalisePlate,
  searchStaffCards,
  searchVehicles,
  sortNotices,
  validName,
  vehiclesOutdated,
} from './rules';
import type { DeliveryRow, GateNotice, KeyEntry, StaffPerson } from './types';

const NOW = Date.parse('2026-12-16T10:00:00Z');
const DAY = 86_400_000;

const view = (over: Partial<OutboxView>): OutboxView => ({
  seq: 1,
  clientEventId: 'c1',
  type: 'DELIVERY_RECEIVE',
  lane: 'A',
  status: 'PENDING',
  attempts: 0,
  deviceRecordedAt: '2026-12-16T09:00:00Z',
  recordedByUserId: null,
  resultCode: null,
  resultEntityId: null,
  timeSuspect: false,
  payload: {},
  ...over,
});

describe('courier tiles (BR-27-60)', () => {
  it('without history: the default list with Other last', () => {
    expect(courierTiles([], NOW)).toEqual([...DEFAULT_COURIERS]);
  });

  it('most used couriers of the last 30 days first, then defaults, no duplicates, at most 8 + Other', () => {
    const history = [
      { name: 'Delhivery', at: NOW - DAY },
      { name: 'delhivery', at: NOW - 2 * DAY },
      { name: 'Zepto', at: NOW - DAY },
      { name: 'Blue Dart', at: NOW - 3 * DAY },
      { name: 'Ekart', at: NOW - 40 * DAY }, // too old
      { name: 'Other', at: NOW - DAY },
    ];
    const tiles = courierTiles(history, NOW);
    expect(tiles.slice(0, 3)).toEqual(['Delhivery', 'Zepto', 'Blue Dart']);
    expect(tiles).not.toContain('Ekart');
    expect(tiles.filter(x => x.toLowerCase() === 'zepto')).toHaveLength(1);
    expect(tiles).toHaveLength(9);
    expect(tiles.at(-1)).toBe('Other');
  });

  it('addCourierUse keeps the newest uses of the last 30 days', () => {
    const h = addCourierUse(
      [
        { name: 'Old', at: NOW - 31 * DAY },
        { name: 'Amazon', at: NOW - DAY },
      ],
      ' Swiggy ',
      NOW,
    );
    expect(h).toEqual([
      { name: 'Swiggy', at: NOW },
      { name: 'Amazon', at: NOW - DAY },
    ]);
  });
});

const delivery = (over: Partial<DeliveryRow>): DeliveryRow => ({
  id: 1,
  unitId: 12,
  unitLabel: 'A-101',
  courierName: 'Amazon',
  recipientName: null,
  packageCount: 1,
  shelfLabel: null,
  isPerishable: false,
  status: 'AT_GATE',
  receivedAt: '2026-12-16T08:00:00Z',
  ageHours: 2,
  codeLocked: false,
  handoverAllowed: true,
  hasPhoto: false,
  version: 1,
  ...over,
});

describe('parcels at the gate', () => {
  it('adds receives not sent yet and hides parcels collected or returned here', () => {
    const rows = mergeParcels({
      server: [delivery({ id: 1 }), delivery({ id: 2, unitLabel: 'B-201' })],
      outbox: [
        view({ seq: 1, clientEventId: 'r1', payload: { unitId: 21, courierName: 'Zepto', packageCount: 2 } }),
        view({ seq: 2, clientEventId: 'x1', type: 'DELIVERY_COLLECT', targetId: 1 }),
        view({ seq: 3, clientEventId: 'r2', payload: { unitId: 12, courierName: 'Swiggy' } }),
        view({ seq: 4, clientEventId: 'x2', type: 'DELIVERY_RETURN', targetClientEventId: 'r2' }),
      ],
      unitLabels: new Map([[21, 'B-201']]),
      since: NOW,
    });
    expect(rows.map(r => r.key).sort()).toEqual(['c:r1', 'd:2']);
    const local = rows.find(r => r.key === 'c:r1')!;
    expect(local).toMatchObject({
      local: true,
      unitLabel: 'B-201',
      courierName: 'Zepto',
      packageCount: 2,
      id: null,
    });
  });

  it('a rejected collect does not hide the parcel; an applied receive after the read shows once', () => {
    const rows = mergeParcels({
      server: [delivery({ id: 1 })],
      outbox: [
        view({ seq: 1, clientEventId: 'x', type: 'DELIVERY_COLLECT', targetId: 1, status: 'REJECTED' }),
        view({
          seq: 2,
          clientEventId: 'r',
          status: 'APPLIED',
          resultEntityId: 9,
          deviceRecordedAt: new Date(NOW + 1000).toISOString(),
          payload: { unitId: 12, courierName: 'Amazon' },
        }),
      ],
      unitLabels: new Map([[12, 'A-101']]),
      since: NOW,
    });
    expect(rows.map(r => r.key).sort()).toEqual(['d:1', 'd:9']);
    expect(rows.find(r => r.key === 'd:9')).toMatchObject({ id: 9, local: false });
  });

  it('collect code and name rules', () => {
    expect(isCollectCode('1234')).toBe(true);
    expect(isCollectCode('123')).toBe(false);
    expect(isCollectCode('12a4')).toBe(false);
    expect(validName(' A ')).toBe(false);
    expect(validName('Ravi')).toBe(true);
  });
});

describe('keys out', () => {
  const key = (over: Partial<KeyEntry>): KeyEntry => ({
    id: 5,
    keyLabel: 'Terrace',
    keyTag: 'T-1',
    issuedToType: 'STAFF',
    issuedToName: 'Raju',
    issuedToMobile: null,
    unitLabel: null,
    purpose: 'Water tank',
    issuedAt: '2026-12-16T08:00:00Z',
    dueBackAt: '2026-12-16T12:00:00Z',
    status: 'OUT',
    overdue: false,
    version: 1,
    ...over,
  });
  it('merges local issues and hides keys returned here (also by targetClientEventId)', () => {
    const rows = mergeKeys({
      server: [key({ id: 5 }), key({ id: 6 })],
      outbox: [
        view({
          seq: 1,
          clientEventId: 'k1',
          type: 'KEY_ISSUE',
          payload: {
            keyLabel: 'Club',
            keyTag: 'C-2',
            issuedToName: 'Meena',
            dueBackAt: new Date(NOW - 1).toISOString(),
          },
        }),
        view({ seq: 2, clientEventId: 'k2', type: 'KEY_RETURN', targetId: 6 }),
        view({ seq: 3, clientEventId: 'k3', type: 'KEY_ISSUE', payload: { keyLabel: 'Gym' } }),
        view({ seq: 4, clientEventId: 'k4', type: 'KEY_RETURN', targetClientEventId: 'k3' }),
      ],
      now: NOW,
    });
    expect(rows.map(r => r.key)).toEqual(['k:5', 'c:k1']);
    expect(rows[1]).toMatchObject({ local: true, overdue: true, keyLabel: 'Club' });
  });

  it('tag and due time', () => {
    expect(normaliseKeyTag(' t 12 ')).toBe('T-12');
    expect(normaliseKeyTag('a/b')).toBeNull();
    expect(dueBackAt(NOW, 4)).toBe(new Date(NOW + 4 * 3_600_000).toISOString());
    expect(dueBackAt(NOW, 0)).toBe(new Date(NOW + 15 * 60_000).toISOString());
  });
});

describe('staff and help (BR-27-17, BR-27-52)', () => {
  const card = (over: Partial<StaffPerson>): StaffPerson => ({
    personType: 'HELP',
    personId: 7,
    name: 'Sunita Pawar',
    label: 'Maid',
    mobile: '98XXXXX678',
    units: ['A-101'],
    insideNow: false,
    canEnter: true,
    blockReason: null,
    verificationStatus: 'VERIFIED',
    ...over,
  });

  it('offline search: name prefix of any word, or the last 4 digits seen online', () => {
    const cards = [card({}), card({ personId: 8, name: 'Ramesh Kale', last4: '4321' })];
    expect(searchStaffCards(cards, 'pa').map(c => c.personId)).toEqual([7]);
    expect(searchStaffCards(cards, 'RAM').map(c => c.personId)).toEqual([8]);
    expect(searchStaffCards(cards, '4321').map(c => c.personId)).toEqual([8]);
    expect(searchStaffCards(cards, 's')).toEqual([]);
  });

  const entry = (over: Partial<OutboxView>) =>
    view({
      type: 'STAFF_ENTRY',
      lane: 'B',
      payload: { personType: 'HELP', personId: 7, direction: 'IN' },
      ...over,
    });

  it('IN before OUT: the last local event wins; a fresh server card is the start; a cached card is unknown', () => {
    expect(insideState(card({ insideNow: true }), [], true)).toBe('INSIDE');
    expect(insideState(card({ insideNow: false }), [], true)).toBe('OUTSIDE');
    expect(insideState(card({ insideNow: true }), [], false)).toBe('UNKNOWN');
    expect(insideState(card({ insideNow: true, stale: true }), [], true)).toBe('UNKNOWN');
    const events = [
      entry({ seq: 1 }),
      entry({ seq: 2, payload: { personType: 'HELP', personId: 7, direction: 'OUT' } }),
    ];
    expect(insideState(card({}), events, false)).toBe('OUTSIDE');
    expect(insideState(card({}), [entry({ seq: 1 })], false)).toBe('INSIDE');
    // a rejected event does not count; another person's event does not count
    expect(insideState(card({}), [entry({ status: 'REJECTED' })], false)).toBe('UNKNOWN');
    expect(
      insideState(
        card({}),
        [entry({ payload: { personType: 'STAFF', personId: 7, direction: 'IN' } })],
        false,
      ),
    ).toBe('UNKNOWN');
    // an applied event older than the fresh server card is already in the card
    const seenAt = Date.parse('2026-12-16T09:30:00Z');
    expect(insideState(card({ insideNow: false, seenAt }), [entry({ status: 'APPLIED' })], true)).toBe(
      'OUTSIDE',
    );
    expect(allowedDirections('INSIDE')).toEqual({ in: false, out: true });
    expect(allowedDirections('OUTSIDE')).toEqual({ in: true, out: false });
    expect(allowedDirections('UNKNOWN')).toEqual({ in: true, out: true });
  });
});

describe('vehicles (BR-27-16)', () => {
  const v = (regNo: string, unitLabel = 'A-101'): VehicleCacheItem => ({
    regNo,
    vehicleClass: 'CAR',
    make: null,
    colour: null,
    unitLabel,
    slots: [],
    ownerFirstName: null,
    status: 'ACTIVE',
  });
  it('normalises and ranks exact, ending, containing', () => {
    expect(normalisePlate(' mh 12-ab 1234 ')).toBe('MH12AB1234');
    const items = [v('MH12CD1234'), v('MH12AB1234'), v('KA011234XY'), v('GJ01AA9999')];
    expect(searchVehicles(items, 'mh12 ab-1234').map(x => x.regNo)).toEqual(['MH12AB1234']);
    expect(searchVehicles(items, '1234').map(x => x.regNo)).toEqual([
      'MH12CD1234',
      'MH12AB1234',
      'KA011234XY',
    ]);
    expect(searchVehicles(items, '12')).toEqual([]);
  });
  it('outdated after 24 hours or when never loaded', () => {
    expect(vehiclesOutdated(null, NOW)).toBe(true);
    expect(vehiclesOutdated(NOW - DAY + 1000, NOW)).toBe(false);
    expect(vehiclesOutdated(NOW - DAY, NOW)).toBe(true);
  });
});

describe('notices, amenity and move codes', () => {
  const n = (id: number, publishedAt: string, isPinned = false): GateNotice => ({
    id,
    title: `N${id}`,
    bodyText: '',
    category: null,
    priority: null,
    isPinned,
    publishedAt,
    expiresAt: null,
  });
  it('pinned first, then newest, at most 20', () => {
    const list = [
      n(1, '2026-12-01T00:00:00Z'),
      n(2, '2026-12-10T00:00:00Z'),
      n(3, '2026-11-01T00:00:00Z', true),
    ];
    expect(sortNotices(list).map(x => x.id)).toEqual([3, 2, 1]);
    expect(sortNotices(Array.from({ length: 25 }, (_, i) => n(i, '2026-12-01T00:00:00Z')))).toHaveLength(20);
  });
  it('booking QR token, booking number and move code', () => {
    const token = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    expect(amenityToken(token)).toBe(token);
    expect(amenityToken(`https://app.example/b/${token.toLowerCase()}`)).toBe(token);
    expect(amenityToken('nope')).toBeNull();
    expect(normaliseBookingNo(' bkg/2026-27/000123 ')).toBe('BKG/2026-27/000123');
    expect(normaliseBookingNo('123')).toBeNull();
    // 4 to 8 digits and the BKG prefix, as the backend checks
    expect(normaliseBookingNo('BKG/2026-27/11')).toBeNull();
    expect(normaliseBookingNo('BKG/2026-27/0011')).toBe('BKG/2026-27/0011');
    expect(normaliseBookingNo('BKG/2026-27/123456789')).toBeNull();
    expect(normaliseBookingNo('ABC/2026-27/000123')).toBeNull();
    expect(normaliseMoveCode('ab12 cd34')).toBe('AB12CD34');
    expect(normaliseMoveCode('AB12')).toBeNull();
  });
});

describe('plural texts (no "1 hours")', () => {
  it('hours, minutes and times read right for 1 and many', async () => {
    const { formatMessage } = await import('@/lib/i18n/format');
    const en = (await import('../../../../messages/en-IN.json')).default as Record<string, string>;
    expect(formatMessage(en['gate.visitor.parking.hours'], { hours: 1 })).toBe('1 hour');
    expect(formatMessage(en['gate.visitor.parking.hours'], { hours: 4 })).toBe('4 hours');
    expect(formatMessage(en['gate.pass.codeLockedFor'], { minutes: 1 })).toContain('in 1 minute.');
    expect(formatMessage(en['gate.safety.sos.escalated'], { n: 1 })).toBe('escalated 1 time');
    expect(formatMessage(en['gate.safety.profile.age'], { n: 1 })).toBe('1 year');
  });
});
