import { beforeEach, describe, expect, it } from 'vitest';
import {
  amenityRaw,
  blackoutRaw,
  bookingDetailRaw,
  bookingRaw,
  listItemRaw,
  pageOf,
  quoteRaw,
  summaryRaw,
} from '@/test/amenitiesAdminFixtures';
import { mockApi, ok, resetAll } from '@/test/helpers';
import { amenitiesAdminService as svc } from './amenitiesAdmin.service';
import { mapAmenity, mapBookingDetail, mapSummary, timelineInOrder } from './amenitiesAdminMappers';

beforeEach(() => resetAll());

const lastUrl = (api: ReturnType<typeof mockApi>) => new URL(String(api.fn.mock.calls.at(-1)?.[0]));
const lastHeaders = (api: ReturnType<typeof mockApi>) =>
  (api.fn.mock.calls.at(-1)?.[1] as RequestInit).headers as Record<string, string>;

describe('amenitiesAdmin mappers', () => {
  it('maps an amenity with rules, cutting TIME to HH:mm and percentages to 4 decimals', () => {
    const a = mapAmenity(
      amenityRaw({
        slotModel: 'NIGHTLY',
        checkInTime: '12:00:00',
        checkOutTime: '11:00:00',
        rules: { weekendSurchargePct: 25, cancellationTiers: [{ minHoursBefore: 0, refundPct: '100' }] },
      }),
    );
    expect(a.checkInTime).toBe('12:00');
    expect(a.checkOutTime).toBe('11:00');
    expect(a.location).toEqual({ id: 7, pathLabel: 'Clubhouse' });
    expect(a.rules?.weekendSurchargePct).toBe('25.0000');
    expect(a.rules?.cancellationTiers).toEqual([{ minHoursBefore: 0, refundPct: '100.0000' }]);
    expect(a.rules?.checkInRequired).toBe(true);
  });

  it('maps the booking detail and drops unknown actions', () => {
    const b = mapBookingDetail(bookingDetailRaw({ allowedActions: ['CANCEL', 'FLY'] }));
    expect(b.allowedActions).toEqual(['CANCEL']);
    expect(b.invoice?.totalPaise).toBe(849600);
    expect(b.gstEstimatePaise).toBe(129600);
    expect(b.unit).toEqual({ id: 51, label: 'A-1203' });
    expect(b.damage).toBeNull();
  });

  it('orders the timeline by time, then by server order for the same instant (deterministic)', () => {
    const b = mapBookingDetail(
      bookingDetailRaw({
        timeline: [
          { at: '2026-11-20T05:00:40.000Z', label: 'Confirmed', byName: null, note: null },
          { at: '2026-11-20T05:00:10.000Z', label: 'Booked', byName: 'Neha Shah', note: null },
          { at: '2026-11-20T05:00:40.000Z', label: 'Checked in', byName: 'Guard', note: null },
          { at: '2026-11-20T05:00:20.000Z', label: 'Paid', byName: 'Neha Shah', note: null },
        ],
      }),
    );
    expect(b.timeline.map(t => t.label)).toEqual(['Booked', 'Paid', 'Confirmed', 'Checked in']);
    // same answer whatever the input order of equal times, and an unparsable time stays after its predecessor
    expect(
      timelineInOrder([
        { at: '2026-11-20T05:01:00.000Z', n: 1 },
        { at: '', n: 2 },
        { at: '2026-11-20T05:00:00.000Z', n: 3 },
      ]).map(x => x.n),
    ).toEqual([3, 1, 2]);
  });

  it('maps cover photo links and damage photos, leaving out photos without a link', () => {
    expect(mapAmenity(amenityRaw({ coverPhotoFileId: 812, coverPhotoUrl: '/f/812' })).coverPhotoUrl).toBe(
      '/f/812',
    );
    expect(mapAmenity(amenityRaw()).coverPhotoUrl).toBeNull();
    const b = mapBookingDetail(
      bookingDetailRaw({
        damage: {
          status: 'PROPOSED',
          proposedPaise: 120000,
          note: 'Broken chair',
          photos: [
            { fileId: 1, url: '/f/1' },
            { fileId: 2, url: null },
          ],
        },
      }),
    );
    expect(b.damage).toEqual({
      status: 'PROPOSED',
      proposedPaise: 120000,
      note: 'Broken chair',
      photos: [{ fileId: 1, url: '/f/1' }],
    });
  });

  it('sums the report totals when the API sends a bare array', () => {
    const r = mapSummary(summaryRaw().rows);
    expect(r.totals.bookings).toBe(34);
    expect(r.totals.bookedHours).toBe(44.5);
    expect(r.totals.name).toBe('Total');
  });
});

describe('amenitiesAdmin service', () => {
  it('lists amenities with only the 8.1 query keys', async () => {
    const api = mockApi({ 'GET /amenities': ok([listItemRaw()], 'OK', pageOf(1)) });
    const r = await svc.list({ status: 'ACTIVE', q: 'c', page: 2 });
    expect(r.items[0].memberRatePaise).toBe(150000);
    const u = lastUrl(api);
    expect(u.searchParams.get('status')).toBe('ACTIVE');
    expect(u.searchParams.get('q')).toBeNull(); // one letter is dropped
    expect(u.searchParams.get('page')).toBe('2');
  });

  it('creates an amenity with an Idempotency-Key and PUTs rules with the rules version', async () => {
    const api = mockApi({
      'POST /amenities': ok(amenityRaw()),
      'PUT /amenities/11/rules': ok({ ...amenityRaw().rules, version: 3 }),
    });
    await svc.create({ ...mapAmenity(amenityRaw()), rules: mapAmenity(amenityRaw()).rules! });
    expect(lastHeaders(api)['Idempotency-Key']).toBeTruthy();
    const rules = await svc.putRules(11, { ...mapAmenity(amenityRaw()).rules!, version: 2 });
    expect(rules.version).toBe(3);
    expect(api.last('PUT', '/amenities/11/rules')?.body).toMatchObject({ version: 2 });
  });

  it('deletes with the version in the body', async () => {
    const api = mockApi({ 'DELETE /amenities/11': ok(null) });
    await svc.remove(11, 3);
    expect(api.last('DELETE', '/amenities/11')?.body).toEqual({ version: 3 });
  });

  it('sends list statuses as one comma list and calendar filters as repeated keys', async () => {
    const api = mockApi({
      'GET /bookings': ok([bookingRaw()], 'OK', pageOf(1)),
      'GET /amenities/calendar': ok({
        amenities: [{ id: 11, name: 'Clubhouse hall', status: 'INACTIVE' }],
        bookings: [],
        blackouts: [],
      }),
    });
    await svc.bookings({ status: ['HELD', 'CONFIRMED'], from: '2026-11-01', q: 'A-12' });
    let u = lastUrl(api);
    expect(u.searchParams.get('status')).toBe('HELD,CONFIRMED');
    expect(u.searchParams.get('q')).toBe('A-12');
    const cal = await svc.calendar({
      from: '2026-11-23',
      to: '2026-11-29',
      amenityId: [11, 21],
      status: ['HELD', 'CONFIRMED'],
    });
    u = lastUrl(api);
    expect(u.pathname).toMatch(/\/amenities\/calendar$/);
    expect(u.searchParams.getAll('amenityId')).toEqual(['11', '21']);
    expect(u.searchParams.getAll('status')).toEqual(['HELD', 'CONFIRMED']);
    expect(u.searchParams.get('from')).toBe('2026-11-23');
    expect(cal.amenities).toEqual([{ id: 11, name: 'Clubhouse hall', status: 'INACTIVE' }]);
  });

  it('creates a blackout and reads the overlap count', async () => {
    mockApi({ 'POST /amenities/blackouts': ok({ blackout: blackoutRaw(), overlappingBookings: 12 }) });
    const r = await svc.createBlackout({
      amenityId: 11,
      kind: 'MAINTENANCE',
      title: 'Deep cleaning',
      startAt: '2026-12-01T04:30:00.000Z',
      endAt: '2026-12-01T12:30:00.000Z',
      cancelExisting: true,
    });
    expect(r.overlappingBookings).toBe(12);
    expect(r.blackout.title).toBe('Deep cleaning');
  });

  it('keeps the create message and the checkout', async () => {
    mockApi({
      'POST /bookings': ok(
        { booking: bookingRaw({ status: 'HELD' }), checkout: null, paymentError: null },
        'Booking confirmed',
      ),
    });
    const r = await svc.createBooking({
      amenityId: 11,
      bookedFor: 'SOCIETY',
      date: '2026-11-28',
      headcount: 1,
    });
    expect(r.message).toBe('Booking confirmed');
    expect(r.booking.status).toBe('HELD');
  });

  it('quotes and maps problems', async () => {
    mockApi({
      'POST /bookings/quote': ok(
        quoteRaw({ available: false, problems: [{ code: 'BOOKING_SLOT_TAKEN', message: 'Taken' }] }),
      ),
    });
    const q = await svc.quote({ amenityId: 11, unitId: 51, date: '2026-11-28', headcount: 2 });
    expect(q.available).toBe(false);
    expect(q.problems[0].code).toBe('BOOKING_SLOT_TAKEN');
  });

  it('reads the report from { from, to, rows, totals } with string hours', async () => {
    mockApi({ 'GET /amenities/reports/summary': ok(summaryRaw()) });
    const r = await svc.summary({ from: '2026-11-01', to: '2026-11-30' });
    expect(r.rows).toHaveLength(2);
    expect(r.rows[1].bookedHours).toBe(30);
    expect(r.totals.bookedHours).toBe(44.5);
    expect(r.totals.name).toBe('Total');
    expect(r.totals.feeBilledPaise).toBe(1699200);
  });

  it('decides damage with an Idempotency-Key', async () => {
    const api = mockApi({ 'POST /bookings/9001/damage/decide': ok(bookingRaw({ damageStatus: 'CHARGED' })) });
    const b = await svc.decideDamage(9001, {
      decision: 'CHARGE',
      amountPaise: 700000,
      reason: 'Broken chairs',
      version: 4,
    });
    expect(b.damageStatus).toBe('CHARGED');
    expect(lastHeaders(api)['Idempotency-Key']).toBeTruthy();
  });
});
