import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { err, futureIso, mockApi, navigationMock, ok, resetAll, router, search } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { ToastProvider } from '@/components/ui/Toast';
import { todayIST } from '@/lib/indiaDate';
import { visibleDestinations as visibleResidentNav } from '@/components/resident/destinations';
import { sampleMe } from '@/test/helpers';
import {
  mapAvailability,
  mapMyAmenity,
  mapMyBookingDetail,
  mapWriteResult,
} from '@/services/amenitiesResidentMappers';
import type { AvailabilityDay } from '@/types/amenities';
import { AmenitiesScreen } from './AmenitiesScreen';
import { AmenityDetailScreen } from './AmenityDetailScreen';
import { MyBookingsScreen } from './MyBookingsScreen';
import { codeText, depositSettlement, rateText, statusChip, tiersInWords } from './format';
import { qrCache } from './qrCache';
import { freeLengths, freeStarts, nightsFrom, pickerRules } from './slots';
import { selectRange, timelineCells } from './timeline';

vi.mock('next/navigation', () => navigationMock());
vi.mock('qrcode', () => ({
  default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,AAAA') },
}));
beforeEach(resetAll);

const PERMS = ['resident.amenities.view', 'resident.amenities.create', 'resident.dues.view'];
const FEATURES = [
  'amenities.amenity_catalogue',
  'amenities.waitlist_with_auto_promotion',
  'amenities.calendar_sync',
];
type Routes = Parameters<typeof mockApi>[0];
function show(ui: React.ReactElement, routes: Routes, perms = PERMS, features = FEATURES) {
  signInAs(perms, features);
  const api = mockApi({ 'GET /me/dues': ok({ units: [{ unitId: 51, unitLabel: 'A-1203' }] }), ...routes });
  render(<ToastProvider>{ui}</ToastProvider>);
  return api;
}
const page = { page: 1, limit: 20, total: 1, totalPages: 1 };
const TOKEN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

const hall = (over: object = {}) => ({
  id: 11,
  name: 'Clubhouse hall',
  amenityType: 'PARTY_HALL',
  description: 'Ground floor hall',
  coverPhotoFileId: null,
  location: { id: 3, pathLabel: 'Clubhouse › Ground' },
  capacity: 80,
  bookingMode: 'EXCLUSIVE',
  slotModel: 'FIXED_SLOTS',
  pricingModel: 'PER_SLOT',
  myRatePaise: 150000,
  guestRatePaise: null,
  depositPaise: 500000,
  paymentMode: 'PAY_NOW',
  requiresApproval: false,
  waitlistEnabled: true,
  eligible: true,
  notEligibleReason: null,
  notEligibleText: null,
  termsText: 'No loud music after 22:00.',
  ...over,
});
const today = todayIST();
const avail = (slots: object[]) => ({
  amenityId: 11,
  slotModel: 'FIXED_SLOTS',
  bookingMode: 'EXCLUSIVE',
  capacity: 80,
  days: [{ date: today, closed: false, slots, blackouts: [] }],
  generatedAt: new Date().toISOString(),
});
const slot = (start: string, end: string, state: string, over: object = {}) => ({
  start,
  end,
  label: null,
  state,
  remaining: null,
  mine: false,
  ...over,
});
const startAt = futureIso(5 * 86400);
const quote = (over: object = {}) => ({
  available: true,
  amenityId: 11,
  localDate: today,
  slotLabel: '17:00–21:00',
  startAt,
  endAt: futureIso(5 * 86400 + 4 * 3600),
  rateType: 'MEMBER',
  ratePaise: 150000,
  baseFeePaise: 600000,
  surchargePaise: 120000,
  feePaise: 720000,
  gstEstimatePaise: 129600,
  depositPaise: 500000,
  estimatedTotalPaise: 1349600,
  paymentMode: 'PAY_NOW',
  requiresApproval: false,
  limits: { month: { limit: 2, used: 1 }, week: null, active: null },
  cancellationTiers: [
    { minHoursBefore: 72, refundPct: '100.0000' },
    { minHoursBefore: 24, refundPct: '50.0000' },
    { minHoursBefore: 0, refundPct: '0.0000' },
  ],
  cancelCutoffMinutes: 360,
  termsText: 'No loud music after 22:00.',
  problems: [],
  ...over,
});
const booking = (over: object = {}) => ({
  id: 9001,
  bookingNo: 'BKG/2026-27/000123',
  status: 'HELD',
  holdReason: 'PAYMENT',
  holdExpiresAt: futureIso(900),
  amenityId: 11,
  amenityName: 'Clubhouse hall',
  bookedFor: 'UNIT',
  unitId: 51,
  unitLabel: 'A-1203',
  localDate: today,
  slotLabel: '17:00–21:00',
  startAt,
  endAt: futureIso(5 * 86400 + 4 * 3600),
  headcount: 1,
  feePaise: 720000,
  chargeTotalPaise: 849600,
  depositPaise: 500000,
  depositStatus: 'AWAITING_PAYMENT',
  damageStatus: 'NONE',
  version: 2,
  ...over,
});
const fakeCheckout = {
  orderId: 7781,
  grossAmountPaise: 1349600,
  expiresAt: futureIso(900),
  gateway: { provider: 'FAKE', gatewayOrderId: 'order_fake_1' },
};

describe('format and pure helpers', () => {
  it('words the cancellation tiers, limits and dues', () => {
    const lines = tiersInWords(quote().cancellationTiers, startAt, 360);
    expect(lines[0]).toMatch(/^Full refund if cancelled before/);
    expect(lines[1]).toMatch(/^50 % refund if cancelled before/);
    expect(lines).toContain('No refund after that.');
    expect(lines[lines.length - 1]).toMatch(/^Cancellation closes at/);
    expect(tiersInWords([], startAt, 0)).toEqual(['No refund on cancellation.']);
    expect(codeText('BOOKING_DUES_PENDING', { balancePaise: 1420000 })).toBe(
      'Booking unavailable: dues of ₹14,200 pending.',
    );
    expect(codeText('BOOKING_LIMIT_REACHED', { limit: 2, used: 2, period: 'MONTH' })).toBe(
      'You have used 2 of 2 bookings this month.',
    );
    expect(rateText({ myRatePaise: 150000, slotModel: 'FREE_DURATION', pricingModel: 'PER_HOUR' })).toBe(
      '₹1,500/hour',
    );
    expect(rateText({ myRatePaise: 150000, slotModel: 'FREE_DURATION', pricingModel: 'PER_SLOT' })).toBe(
      '₹1,500/booking',
    );
    expect(rateText({ myRatePaise: 0, slotModel: 'FIXED_SLOTS', pricingModel: 'FREE' })).toBe('Free');
    expect(statusChip({ status: 'HELD', holdReason: 'OFFER' })[0]).toBe('Slot offered');
  });
  it('offers free-duration starts and lengths around busy times, and nightly runs', () => {
    const day: AvailabilityDay = {
      date: '2026-11-14',
      closed: false,
      open: [{ start: '06:00', end: '09:00' }],
      // 07:00–08:00 IST
      busy: [{ startAt: '2026-11-14T01:30:00.000Z', endAt: '2026-11-14T02:30:00.000Z', kind: 'BOOKED' }],
      blackouts: [],
    };
    expect(freeStarts(day)).toEqual(['06:00', '06:30', '08:00', '08:30']);
    expect(freeLengths(day, '06:00')).toEqual([30, 60]);
    expect(freeLengths(day, '08:00')).toEqual([30, 60]);
    expect(
      nightsFrom(
        [
          { date: 'a', state: 'AVAILABLE' },
          { date: 'b', state: 'AVAILABLE' },
          { date: 'c', state: 'BOOKED' },
        ],
        'a',
      ),
    ).toBe(2);
  });
  it('maps write results and the resident detail', () => {
    const r = mapWriteResult({ booking: booking(), checkout: fakeCheckout, paymentError: null }, 'Held');
    expect(r.booking.bookingNo).toBe('BKG/2026-27/000123');
    expect(r.checkout?.orderId).toBe(7781);
    expect(r.message).toBe('Held');
    const d = mapMyBookingDetail({
      ...booking({ status: 'CONFIRMED' }),
      checkInToken: TOKEN,
      refundPreview: { refundPct: '50.0000', creditPaise: 424800 },
    });
    expect(d.checkInToken).toBe(TOKEN);
    expect(d.refundPreview?.creditPaise).toBe(424800);
    expect(d.payable).toBeNull();
  });
});

describe('free-duration timeline helpers (11.5)', () => {
  // 06:00–10:00 open; 07:00–08:00 IST booked by A-101; 09:30–10:00 IST closed for cleaning
  const day: AvailabilityDay = {
    date: '2026-11-14',
    closed: false,
    open: [{ start: '06:00', end: '10:00' }],
    busy: [
      {
        startAt: '2026-11-14T01:30:00.000Z',
        endAt: '2026-11-14T02:30:00.000Z',
        kind: 'BOOKED',
        unitLabel: 'A-101',
      },
      {
        startAt: '2026-11-14T04:00:00.000Z',
        endAt: '2026-11-14T04:30:00.000Z',
        kind: 'BLACKOUT',
        title: 'Cleaning',
      },
    ],
    blackouts: [],
  };
  it('cuts the day into cells with booked, closed and past times', () => {
    const cells = timelineCells(day);
    expect(cells.map(c => c.state)).toEqual([
      'FREE',
      'FREE',
      'BOOKED',
      'BOOKED',
      'FREE',
      'FREE',
      'FREE',
      'BLACKOUT',
    ]);
    expect(cells[2].note).toBe('A-101');
    expect(cells[7].note).toBe('Cleaning');
    expect(
      timelineCells(day, 6 * 60 + 30)
        .slice(0, 2)
        .map(c => c.state),
    ).toEqual(['PAST', 'PAST']);
    expect(timelineCells({ ...day, open: [] })).toEqual([]);
  });
  it('selects a range that stops at busy times and keeps the bounds', () => {
    const cells = timelineCells(day);
    expect(selectRange(cells, 4, 6)).toEqual({ start: '08:00', minutes: 90 });
    expect(selectRange(cells, 6, 4)).toEqual({ start: '08:00', minutes: 90 });
    expect(selectRange(cells, 0, 7)).toEqual({ start: '06:00', minutes: 60 });
    expect(selectRange(cells, 2, 4)).toBeNull();
    // the amenity's own rules plug in as arguments (e.g. 2 h minimum, 1 h maximum, 15-minute steps)
    expect(selectRange(cells, 4, 4, { stepMinutes: 30, minMinutes: 90, maxMinutes: null })).toEqual({
      start: '08:00',
      minutes: 90,
    });
    expect(selectRange(cells, 0, 0, { stepMinutes: 30, minMinutes: 120, maxMinutes: null })).toBeNull();
    expect(selectRange(cells, 4, 6, { stepMinutes: 30, minMinutes: 30, maxMinutes: 60 })).toEqual({
      start: '08:00',
      minutes: 60,
    });
    expect(selectRange(cells, 6, 4, { stepMinutes: 30, minMinutes: 30, maxMinutes: 60 })).toEqual({
      start: '08:30',
      minutes: 60,
    });
    const quarter = timelineCells(day, null, { stepMinutes: 15, minMinutes: 15, maxMinutes: null });
    expect(quarter).toHaveLength(16);
  });
});

describe('booking constraints in the picker (8.5, 8.19)', () => {
  // 06:00–10:00 open; 07:00–08:00 IST booked
  const day: AvailabilityDay = {
    date: '2026-11-14',
    closed: false,
    open: [{ start: '06:00', end: '10:00' }],
    busy: [{ startAt: '2026-11-14T01:30:00.000Z', endAt: '2026-11-14T02:30:00.000Z', kind: 'BOOKED' }],
    blackouts: [],
  };
  it('maps the flat constraints and falls back to the defaults when they are missing', () => {
    const a = mapMyAmenity({
      ...hall(),
      slotGranularityMinutes: 60,
      minDurationMinutes: 120,
      maxDurationMinutes: 240,
      bufferMinutes: 30,
      checkInTime: '14:00:00',
      maxHeadcountPerBooking: 10,
      maxHeadcount: 10,
      minNoticeMinutes: 120,
      maxAdvanceDays: 60,
    });
    expect(a.checkInTime).toBe('14:00');
    expect(a.minNights).toBeNull();
    expect(pickerRules(a)).toMatchObject({
      stepMinutes: 60,
      minMinutes: 120,
      maxMinutes: 240,
      bufferMinutes: 30,
      maxHeadcount: 10,
      minNoticeMinutes: 120,
      maxAdvanceDays: 60,
      minNights: 1,
      maxNights: 30,
    });
    // the newer availability response wins over the list item
    const av = mapAvailability({ ...avail([]), maxHeadcount: 4, maxAdvanceDays: 7 });
    expect(pickerRules(a, av)).toMatchObject({ maxHeadcount: 4, maxAdvanceDays: 7, minMinutes: 120 });
    expect(pickerRules(mapMyAmenity(hall()))).toEqual({
      stepMinutes: 30,
      minMinutes: 30,
      maxMinutes: null,
      bufferMinutes: 0,
      minNoticeMinutes: 0,
      maxAdvanceDays: 13,
      minNights: 1,
      maxNights: 30,
      maxHeadcount: 80,
      checkInTime: null,
      checkOutTime: null,
    });
    expect(pickerRules({ capacity: 80, maxHeadcountPerBooking: 6 }).maxHeadcount).toBe(6);
  });
  it('offers only starts with a valid length, in steps and bounds, keeping the buffer', () => {
    const twoHours = pickerRules({ capacity: 1, minDurationMinutes: 120 });
    // 06:00 and 08:30 have no 2 h free run: they are not offered at all
    expect(freeStarts(day, null, twoHours)).toEqual(['08:00']);
    expect(freeLengths(day, '08:00', twoHours)).toEqual([120]);
    expect(freeLengths(day, '06:00', twoHours)).toEqual([]);
    const hourly = pickerRules({ capacity: 1, slotGranularityMinutes: 60, maxDurationMinutes: 60 });
    expect(freeStarts(day, null, hourly)).toEqual(['06:00', '08:00', '09:00']);
    expect(freeLengths(day, '08:00', hourly)).toEqual([60]);
    // a 30-minute buffer must fit before the 07:00 booking
    const buffered = pickerRules({ capacity: 1, bufferMinutes: 30 });
    expect(freeLengths(day, '06:00', buffered)).toEqual([30]);
    expect(freeStarts(day, null, buffered)).toEqual(['06:00', '08:00', '08:30', '09:00', '09:30']);
    expect(
      timelineCells(day, null, buffered)
        .map(c => c.state)
        .slice(0, 3),
    ).toEqual(['FREE', 'BUFFER', 'BOOKED']);
    expect(selectRange(timelineCells(day, null, buffered), 0, 1, buffered)).toEqual({
      start: '06:00',
      minutes: 30,
    });
    // the cut-off (clock plus notice) hides the earlier starts
    expect(freeStarts(day, 8 * 60 + 30)).toEqual(['09:00', '09:30']);
    const nights = ['a', 'b', 'c', 'd'].map(date => ({ date, state: 'AVAILABLE' as const }));
    expect(nightsFrom(nights, 'a', 3)).toBe(3);
  });
});

describe('resident nav', () => {
  it('shows Amenities and My bookings with resident.amenities.view only', () => {
    const hrefs = (p: string[]) =>
      visibleResidentNav(sampleMe({ permissions: p, features: FEATURES })).map(i => i.href);
    expect(hrefs(['resident.amenities.view'])).toEqual(
      expect.arrayContaining(['/resident/community/amenities', '/resident/community/bookings']),
    );
    expect(hrefs(['resident.home.view'])).not.toContain('/resident/community/amenities');
  });
});

describe('QR cache (BR-25-31)', () => {
  const pass = (id: number, endAt: string) => ({
    bookingId: id,
    token: TOKEN,
    bookingNo: `BKG/2026-27/00000${id}`,
    amenityName: 'Gym',
    slotLabel: '06:00–07:00',
    localDate: today,
    unitLabel: 'A-1203',
    endAt,
  });
  it('keeps passes for the next 8 days only, per user, and drops expired ones', () => {
    qrCache.save(101, pass(1, futureIso(3600)));
    qrCache.save(101, pass(2, futureIso(30 * 86400)));
    expect(qrCache.list(101).map(p => p.bookingId)).toEqual([1]);
    expect(qrCache.list(202)).toEqual([]);
    expect(qrCache.list(101, Date.now() + 2 * 3600_000)).toEqual([]);
    qrCache.save(101, pass(3, futureIso(3600)));
    qrCache.remove(101, 3);
    expect(qrCache.get(101, 3)).toBeNull();
  });
  it('survives blocked storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => qrCache.save(101, pass(1, futureIso(3600)))).not.toThrow();
    expect(qrCache.list(101)).toEqual([]);
  });
});

describe('Amenities list (11.5)', () => {
  it('shows rate, approval and deposit badges and greys a not-eligible amenity', async () => {
    const api = show(<AmenitiesScreen />, {
      'GET /me/amenities': ok([
        hall({ requiresApproval: true, coverPhotoFileId: 812, coverPhotoUrl: '/f/812' }),
        hall({
          id: 12,
          name: 'Gym',
          myRatePaise: 0,
          depositPaise: 0,
          eligible: false,
          notEligibleReason: 'RELATION',
          notEligibleText: 'Your role in the flat cannot book this amenity.',
        }),
      ]),
    });
    const link = await screen.findByRole('link', { name: /Clubhouse hall/ });
    expect(link).toHaveAttribute('href', '/resident/amenities/11?unitId=51');
    expect(within(link).getByText('Needs approval')).toBeInTheDocument();
    expect(within(link).getByText('Deposit ₹5,000')).toBeInTheDocument();
    expect(within(link).getByText('₹1,500/slot')).toBeInTheDocument();
    expect(link.querySelector('img')).toHaveAttribute('src', '/f/812');
    expect(screen.queryByRole('link', { name: /Gym/ })).toBeNull();
    expect(screen.getByText('Your role in the flat cannot book this amenity.')).toBeInTheDocument();
    await waitFor(() =>
      expect(api.fn.mock.calls.some(c => String(c[0]).includes('/me/amenities?unitId=51'))).toBe(true),
    );
  });
  it('is hidden without the view permission', async () => {
    show(<AmenitiesScreen />, {}, ['resident.home.view']);
    expect(await screen.findByText('You do not have access')).toBeInTheDocument();
  });
  it('shows an empty state', async () => {
    show(<AmenitiesScreen />, { 'GET /me/amenities': ok([]) });
    expect(await screen.findByText('No amenities yet')).toBeInTheDocument();
  });
});

describe('Amenity detail, slot picker and review sheet', () => {
  const routes = (over: Routes = {}): Routes => ({
    'GET /me/amenities': ok([hall()]),
    'GET /me/amenities/11/availability': ok(
      avail([
        slot('17:00', '21:00', 'AVAILABLE'),
        slot('10:00', '14:00', 'BOOKED'),
        slot('06:00', '08:00', 'CLOSED', { title: 'Painting' }),
      ]),
    ),
    'POST /me/bookings/quote': ok(quote()),
    ...over,
  });

  it('books a slot, shows the breakdown and tiers, then the hold countdown and the test payment', async () => {
    const api = show(
      <AmenityDetailScreen id={11} unitId={51} />,
      routes({
        'POST /me/bookings': ok(
          { booking: booking(), checkout: fakeCheckout, paymentError: null },
          'Booking held. Complete payment within 15 minutes.',
        ),
        'POST /dev/payments/order_fake_1/pay': ok({ gatewayPaymentId: 'pay_1', status: 'captured' }),
        'POST /me/payables/payment-orders/7781/verify': ok({ status: 'PAID' }),
      }),
    );
    expect(await screen.findByText('Closed: Painting')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /17:00–21:00/ }));
    await userEvent.click(screen.getByRole('button', { name: 'More people' }));
    await userEvent.click(screen.getByRole('button', { name: 'Review booking' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('₹13,496')).toBeInTheDocument();
    expect(within(dialog).getByText('GST (estimate)')).toBeInTheDocument();
    expect(within(dialog).getByText('Refundable deposit')).toBeInTheDocument();
    expect(within(dialog).getByText(/^Full refund if cancelled before/)).toBeInTheDocument();
    expect(api.last('POST', '/me/bookings/quote')?.body).toEqual({
      amenityId: 11,
      unitId: 51,
      headcount: 2,
      date: today,
      startTime: '17:00',
      endTime: '21:00',
    });
    const pay = within(dialog).getByRole('button', { name: 'Pay ₹13,496' });
    expect(pay).toBeDisabled();
    await userEvent.click(within(dialog).getByLabelText('I agree to the house rules'));
    await userEvent.click(pay);
    expect(await within(dialog).findByText(/Booking held/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Slot held for you for/)).toBeInTheDocument();
    const create = api.last('POST', '/me/bookings');
    expect(create?.body).toMatchObject({ amenityId: 11, unitId: 51, headcount: 2 });
    expect(create?.body).not.toHaveProperty('joinWaitlist');
    const idem = api.fn.mock.calls.find(
      c => String(c[0]).endsWith('/me/bookings') && (c[1] as RequestInit).method === 'POST',
    );
    expect(new Headers((idem?.[1] as RequestInit).headers).get('Idempotency-Key')).toBeTruthy();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Pay (success)' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/resident/pay/status/7781'));
  });

  it('explains a dues block with a Pay dues link and blocks booking', async () => {
    show(
      <AmenityDetailScreen id={11} unitId={51} />,
      routes({
        'POST /me/bookings/quote': ok(
          quote({
            available: false,
            termsText: null,
            problems: [
              { code: 'BOOKING_DUES_PENDING', message: '1420000', details: { balancePaise: 1420000 } },
            ],
          }),
        ),
      }),
    );
    await userEvent.click(await screen.findByRole('button', { name: /17:00–21:00/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Review booking' }));
    expect(await screen.findByText(/Booking unavailable: dues of ₹14,200 pending/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pay dues' })).toHaveAttribute('href', '/resident/pay?unitId=51');
    expect(screen.getByRole('button', { name: 'Pay ₹13,496' })).toBeDisabled();
  });

  it('joins the waitlist on a taken slot and asks for a purpose when approval is needed', async () => {
    const api = show(
      <AmenityDetailScreen id={11} unitId={51} />,
      routes({
        'POST /me/bookings/quote': ok(
          quote({
            available: false,
            requiresApproval: true,
            termsText: null,
            problems: [{ code: 'BOOKING_SLOT_TAKEN', message: 'taken', details: { waitlistAllowed: true } }],
          }),
        ),
        'POST /me/bookings': ok(
          {
            booking: booking({ status: 'WAITLISTED', holdReason: null }),
            checkout: null,
            paymentError: null,
          },
          'Added to the waitlist',
        ),
      }),
    );
    await userEvent.click(await screen.findByRole('button', { name: /10:00–14:00/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Join waitlist' }));
    const dialog = await screen.findByRole('dialog');
    const join = await within(dialog).findByRole('button', { name: 'Join waitlist' });
    expect(join).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText(/Purpose/), 'Birthday');
    await userEvent.click(join);
    expect(await within(dialog).findByText(/You are on the waitlist/)).toBeInTheDocument();
    expect(api.last('POST', '/me/bookings')?.body).toMatchObject({ joinWaitlist: true, purpose: 'Birthday' });
  });

  it('keeps a taken slot closed when the amenity has no waitlist', async () => {
    show(
      <AmenityDetailScreen id={11} unitId={51} />,
      routes({ 'GET /me/amenities': ok([hall({ waitlistEnabled: false })]) }),
    );
    expect(await screen.findByRole('button', { name: /10:00–14:00/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /17:00–21:00/ })).toBeEnabled();
  });

  it('offers the waitlist when the slot was taken at the last second', async () => {
    const api = show(
      <AmenityDetailScreen id={11} unitId={51} />,
      routes({
        'POST /me/bookings/quote': ok(quote({ termsText: null })),
        'POST /me/bookings': [
          err(409, 'BOOKING_SLOT_TAKEN', [{ field: 'slot', message: 'taken', waitlistAllowed: true }]),
          ok({
            booking: booking({ status: 'WAITLISTED', holdReason: null }),
            checkout: null,
            paymentError: null,
          }),
        ],
      }),
    );
    await userEvent.click(await screen.findByRole('button', { name: /17:00–21:00/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Review booking' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Pay ₹13,496' }));
    expect(await screen.findByText(/Someone just booked this slot/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Join waitlist' }));
    await waitFor(() => expect(api.last('POST', '/me/bookings')?.body).toMatchObject({ joinWaitlist: true }));
  });

  it('shows the payment error when the gateway is not set up', async () => {
    show(
      <AmenityDetailScreen id={11} unitId={51} />,
      routes({
        'POST /me/bookings/quote': ok(quote({ termsText: null })),
        'POST /me/bookings': ok({
          booking: booking(),
          checkout: null,
          paymentError: { code: 'GATEWAY_NOT_CONFIGURED', message: 'x' },
        }),
      }),
    );
    await userEvent.click(await screen.findByRole('button', { name: /17:00–21:00/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Review booking' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Pay ₹13,496' }));
    expect(await screen.findByText(/Online payment is not available/)).toBeInTheDocument();
  });

  describe('free-duration timeline', () => {
    const at = (hhmm: string) => new Date(`${today}T${hhmm}:00+05:30`).toISOString();
    const freeRoutes = (): Routes => ({
      'GET /me/amenities': ok([hall({ slotModel: 'FREE_DURATION', pricingModel: 'PER_HOUR' })]),
      'GET /me/amenities/11/availability': ok({
        amenityId: 11,
        slotModel: 'FREE_DURATION',
        bookingMode: 'EXCLUSIVE',
        capacity: 80,
        days: [
          {
            date: today,
            closed: false,
            open: [{ start: '06:00', end: '10:00' }],
            busy: [{ startAt: at('07:00'), endAt: at('08:00'), kind: 'BOOKED', unitLabel: 'A-101' }],
            blackouts: [],
          },
        ],
        generatedAt: new Date().toISOString(),
      }),
    });
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(`${today}T03:00:00+05:30`));
    });
    afterEach(() => vi.useRealTimers());
    const cell = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name} to `) });

    it('shows booked times and picks a range by dragging, in step with the Start and For selects', async () => {
      show(<AmenityDetailScreen id={11} unitId={51} />, freeRoutes());
      const timeline = await screen.findByRole('group', { name: 'Timeline' });
      expect(
        within(timeline).getByRole('button', { name: '07:00 to 07:30, booked (A-101)' }),
      ).toHaveAttribute('aria-disabled', 'true');
      fireEvent.pointerDown(cell('08:00'));
      fireEvent.pointerEnter(cell('08:30'));
      fireEvent.pointerEnter(cell('09:30'));
      fireEvent.pointerUp(window);
      await waitFor(() => expect(screen.getByLabelText(/^Start/)).toHaveValue('08:00'));
      expect(screen.getByLabelText(/^For/)).toHaveValue('120');
      expect(cell('09:30')).toHaveAttribute('aria-pressed', 'true');
      expect(cell('06:00')).toHaveAttribute('aria-pressed', 'false');
      expect(screen.getByText('08:00–10:00 · 2 h')).toBeInTheDocument();
      // a drag over a booked time stops before it
      fireEvent.pointerDown(cell('06:00'));
      fireEvent.pointerEnter(cell('08:30'));
      fireEvent.pointerUp(window);
      await waitFor(() => expect(screen.getByLabelText(/^For/)).toHaveValue('60'));
      expect(screen.getByLabelText(/^Start/)).toHaveValue('06:00');
    });

    it('works from the keyboard: Enter picks a start, Shift + arrow stretches it', async () => {
      show(<AmenityDetailScreen id={11} unitId={51} />, freeRoutes());
      await screen.findByRole('group', { name: 'Timeline' });
      const first = cell('06:00');
      expect(first).toHaveAttribute('tabindex', '0');
      expect(cell('07:00')).toHaveAttribute('tabindex', '-1');
      first.focus();
      await userEvent.keyboard('{Enter}');
      await waitFor(() => expect(screen.getByLabelText(/^Start/)).toHaveValue('06:00'));
      expect(screen.getByLabelText(/^For/)).toHaveValue('30');
      await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}');
      await waitFor(() => expect(screen.getByLabelText(/^For/)).toHaveValue('60'));
      expect(cell('06:30')).toHaveFocus();
      // the next free time is after the booking: focus jumps there, the range stops before the booking
      await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}');
      expect(cell('08:00')).toHaveFocus();
      expect(screen.getByLabelText(/^For/)).toHaveValue('60');
      // the selects still work and the timeline follows them
      await userEvent.selectOptions(screen.getByLabelText(/^Start/), '08:30');
      expect(cell('08:30')).toHaveAttribute('aria-pressed', 'true');
    });
  });

  describe('amenity rules', () => {
    const at = (hhmm: string) => new Date(`${today}T${hhmm}:00+05:30`).toISOString();
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(`${today}T03:00:00+05:30`));
    });
    afterEach(() => vi.useRealTimers());
    const freeHall = (over: object = {}) => ({
      'GET /me/amenities': ok([
        hall({ slotModel: 'FREE_DURATION', pricingModel: 'PER_HOUR', minDurationMinutes: 120, ...over }),
      ]),
      'GET /me/amenities/11/availability': ok({
        amenityId: 11,
        slotModel: 'FREE_DURATION',
        bookingMode: 'EXCLUSIVE',
        capacity: 80,
        minDurationMinutes: 120,
        maxHeadcount: 2,
        days: [
          {
            date: today,
            closed: false,
            open: [{ start: '06:00', end: '10:00' }],
            busy: [{ startAt: at('07:00'), endAt: at('08:00'), kind: 'BOOKED', unitLabel: 'A-101' }],
            blackouts: [],
          },
        ],
        generatedAt: new Date().toISOString(),
      }),
      'POST /me/bookings/quote': ok(quote()),
    });

    it('a seeded hall with a 2 h minimum picks 120 minutes, offers only starts that fit, and caps the people', async () => {
      const api = show(<AmenityDetailScreen id={11} unitId={51} />, freeHall());
      await screen.findByRole('group', { name: 'Timeline' });
      const startSel = screen.getByLabelText(/^Start/);
      expect(
        within(startSel)
          .getAllByRole('option')
          .map(o => o.textContent),
      ).toEqual(['Choose', '08:00']);
      await userEvent.selectOptions(startSel, '08:00');
      expect(screen.getByLabelText(/^For/)).toHaveValue('120');
      expect(within(screen.getByLabelText(/^For/)).getAllByRole('option')).toHaveLength(1);
      // a tap on the timeline also stretches to the minimum
      fireEvent.click(screen.getByRole('button', { name: /^08:00 to / }));
      expect(screen.getByText('08:00–10:00 · 2 h')).toBeInTheDocument();
      const more = screen.getByRole('button', { name: 'More people' });
      await userEvent.click(more);
      expect(more).toBeDisabled();
      await userEvent.click(screen.getByRole('button', { name: 'Review booking' }));
      await screen.findByRole('dialog');
      await waitFor(() =>
        expect(api.last('POST', '/me/bookings/quote')?.body).toMatchObject({
          headcount: 2,
          startTime: '08:00',
          endTime: '10:00',
        }),
      );
    });

    it('keeps the minimum notice and the booking window', async () => {
      show(
        <AmenityDetailScreen id={11} unitId={51} />,
        freeHall({ minNoticeMinutes: 300, maxAdvanceDays: 2 }),
      );
      await screen.findByRole('group', { name: 'Timeline' });
      // 03:00 now + 5 h notice: nothing before 08:00 can start
      expect(screen.getByRole('button', { name: /^06:00 to 06:30/ })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
      expect(
        within(screen.getByLabelText(/^Start/))
          .getAllByRole('option')
          .map(o => o.textContent),
      ).toEqual(['Choose', '08:00']);
      expect(within(screen.getByRole('group', { name: 'Date' })).getAllByRole('button')).toHaveLength(3);
    });
  });

  it('cannot pick a slot without the create permission and reports an unknown amenity', async () => {
    show(<AmenityDetailScreen id={99} unitId={51} />, routes(), ['resident.amenities.view']);
    expect(await screen.findByText('This amenity is not available')).toBeInTheDocument();
  });
});

describe('My bookings (11.5)', () => {
  const list = (items: object[]) => ok(items, 'OK', { pagination: page });

  it('shows a QR from the detail and keeps it for offline use', async () => {
    show(<MyBookingsScreen />, {
      'GET /me/bookings': list([booking({ status: 'CONFIRMED', holdReason: null, holdExpiresAt: null })]),
      'GET /me/bookings/9001': ok({ ...booking({ status: 'CONFIRMED' }), checkInToken: TOKEN }),
    });
    expect(await screen.findByText('Confirmed')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add to calendar' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show QR' }));
    expect(await screen.findByAltText('Check-in QR code for BKG/2026-27/000123')).toBeInTheDocument();
    expect(qrCache.get(101, 9001)?.token).toBe(TOKEN);
  });

  it('shows saved QR codes when offline', async () => {
    qrCache.save(101, {
      bookingId: 9001,
      token: TOKEN,
      bookingNo: 'BKG/2026-27/000123',
      amenityName: 'Clubhouse hall',
      slotLabel: '17:00–21:00',
      localDate: today,
      unitLabel: 'A-1203',
      endAt: futureIso(3600),
    });
    signInAs(PERMS, FEATURES);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    render(
      <ToastProvider>
        <MyBookingsScreen />
      </ToastProvider>,
    );
    const saved = await screen.findByRole('region', { name: 'Saved QR codes' });
    expect(await within(saved).findByAltText('Check-in QR code for BKG/2026-27/000123')).toBeInTheDocument();
    expect(within(saved).getByText(/Saved on this device/)).toBeInTheDocument();
  });

  it('cancels with the refund preview and the booking version', async () => {
    const api = show(<MyBookingsScreen />, {
      'GET /me/bookings': list([booking({ status: 'CONFIRMED', holdReason: null })]),
      'GET /me/bookings/9001': ok({
        ...booking({ status: 'CONFIRMED', version: 5 }),
        refundPreview: { refundPct: '50.0000', creditPaise: 424800 },
      }),
      'POST /me/bookings/9001/cancel': ok({
        id: 9001,
        status: 'CANCELLED',
        refundPct: '50.0000',
        creditedPaise: 424800,
        depositStatus: 'HELD',
        depositNote: null,
        version: 6,
      }),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/You get ₹4,248 back \(50 % of the fee\)/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel booking' }));
    await waitFor(() => expect(api.last('POST', '/me/bookings/9001/cancel')?.body).toEqual({ version: 5 }));
    expect(await screen.findByText('Booking cancelled. ₹4,248 credited to your flat.')).toBeInTheDocument();
  });

  it('says when it is too late to cancel', async () => {
    show(<MyBookingsScreen />, {
      'GET /me/bookings': list([booking({ status: 'CONFIRMED', holdReason: null })]),
      'GET /me/bookings/9001': ok(booking({ status: 'CONFIRMED' })),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('It is too late to cancel this booking.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel booking' })).toBeDisabled();
  });

  it('resumes the payment of a held booking', async () => {
    const api = show(<MyBookingsScreen />, {
      'GET /me/bookings': list([booking()]),
      'POST /me/bookings/9001/pay': ok({ booking: booking(), checkout: fakeCheckout, paymentError: null }),
    });
    expect(await screen.findByText('Payment pending')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Pay now' }));
    expect(await screen.findByRole('dialog', { name: 'Complete your payment' })).toBeInTheDocument();
    expect(screen.getByText('₹13,496')).toBeInTheDocument();
    expect(api.last('POST', '/me/bookings/9001/pay')?.body).toEqual({});
  });

  it('accepts a waitlist offer, asking for the purpose when the API needs it', async () => {
    const api = show(<MyBookingsScreen />, {
      'GET /me/bookings': list([booking({ holdReason: 'OFFER', version: 3 })]),
      'POST /me/bookings/9001/accept-offer': [
        err(400, 'VALIDATION_FAILED', [{ field: 'purpose', message: 'Required' }]),
        ok(
          {
            booking: booking({ status: 'PENDING_APPROVAL', holdReason: null }),
            checkout: null,
            paymentError: null,
          },
          'Sent for approval',
        ),
      ],
    });
    expect(await screen.findByText('Slot offered')).toBeInTheDocument();
    expect(screen.getAllByText(/Offer ends in/).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: 'Accept offer' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Accept offer' }));
    await userEvent.type(await within(dialog).findByLabelText('Purpose'), 'Family dinner');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Accept offer' }));
    await waitFor(() =>
      expect(api.last('POST', '/me/bookings/9001/accept-offer')?.body).toEqual({
        version: 3,
        purpose: 'Family dinner',
      }),
    );
    expect(await screen.findByText('Sent for approval')).toBeInTheDocument();
  });

  it('shows the deposit and damage settlement in the booking detail', async () => {
    show(<MyBookingsScreen />, {
      'GET /me/bookings': list([
        booking({ status: 'COMPLETED', holdReason: null, depositStatus: 'REFUNDED' }),
      ]),
      'GET /me/bookings/9001': ok({
        ...booking({ status: 'COMPLETED', holdReason: null, holdExpiresAt: null, damageStatus: 'CHARGED' }),
        depositStatus: 'REFUNDED',
        depositRefundedPaise: 380000,
        depositSettleRequestedAt: '2026-11-20T10:00:00.000Z',
        damageProposedPaise: 120000,
        damageChargedPaise: 120000,
        damageDeductedPaise: 120000,
        damageInvoiceId: null,
        damage: {
          status: 'CHARGED',
          proposedPaise: 120000,
          note: 'One chair broken',
          photos: [{ fileId: 77, url: 'https://files.test/77.jpg' }],
        },
      }),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Details' }));
    const section = await screen.findByRole('region', { name: 'Deposit and damage' });
    expect(within(section).getByText('Deposit refunded')).toBeInTheDocument();
    const row = (label: string) => within(section).getByText(label).nextElementSibling?.textContent;
    expect(row('Deposit')).toBe('₹5,000');
    expect(row('Damage charged')).toBe('₹1,200');
    expect(row('Deducted from deposit')).toBe('₹1,200');
    expect(row('Refunded')).toBe('₹3,800');
    expect(within(section).queryByText('Billed to your flat')).toBeNull();
    expect(within(section).getByText('One chair broken')).toBeInTheDocument();
    expect(within(section).getByAltText('Damage photo 1')).toHaveAttribute(
      'src',
      'https://files.test/77.jpg',
    );
  });

  it('opens the booking of a notification link (?booking=<id>) without a list click', async () => {
    search.current = new URLSearchParams('booking=9001');
    show(<MyBookingsScreen />, {
      'GET /me/bookings': list([]),
      'GET /me/bookings/9001': ok({
        ...booking({ status: 'COMPLETED', holdReason: null, holdExpiresAt: null }),
        depositStatus: 'FORFEITED',
        depositRefundedPaise: 0,
        depositSettleRequestedAt: null,
        damageChargedPaise: 500000,
        damageDeductedPaise: 500000,
        damageInvoiceId: null,
        damage: { status: 'CHARGED', proposedPaise: 500000, note: 'Glass door broken', photos: [] },
      }),
    });
    const dlg = await screen.findByRole('dialog', { name: 'Clubhouse hall' });
    const section = await within(dlg).findByRole('region', { name: 'Deposit and damage' });
    expect(within(section).getByText('Deposit kept for damage')).toBeInTheDocument();
    expect(within(section).getByText('Forfeited')).toBeInTheDocument();
    expect(within(section).queryByText('Refunded')).toBeNull();
    expect(section).not.toHaveTextContent('₹0');
  });

  it('works out the settlement for an excess charge, a pending review and a waiver', () => {
    const base = {
      depositPaise: 500000,
      depositStatus: 'FORFEITED' as const,
      depositRefundedPaise: 0,
      depositSettleRequestedAt: null,
      damageChargedPaise: 700000,
      damageDeductedPaise: 500000,
      damage: { status: 'CHARGED' as const, proposedPaise: 700000, note: 'Table burnt', photos: [] },
    };
    const forfeited = depositSettlement(base)!;
    expect(forfeited.chip).toEqual(['Deposit kept for damage', 'bad']);
    expect(forfeited.lines).toEqual([
      { label: 'Deposit', value: '₹5,000' },
      { label: 'Damage charged', value: '₹7,000' },
      { label: 'Deducted from deposit', value: '₹5,000' },
      { label: 'Billed to your flat', value: '₹2,000' },
      { label: 'Forfeited', value: '₹5,000 kept by the society' },
    ]);
    expect(forfeited.lines.some(l => l.label === 'Refunded')).toBe(false);
    const settledForfeit = depositSettlement({
      ...base,
      depositSettleRequestedAt: '2026-11-20T10:00:00.000Z',
    })!;
    expect(settledForfeit.lines.map(l => l.label)).toContain('Settled');
    expect(settledForfeit.lines.map(l => l.label)).not.toContain('Refund raised');
    // A booking still waiting for approval has its deposit set but not asked for yet (deposit status NONE).
    expect(depositSettlement({ ...base, depositStatus: 'NONE', damage: null })!.chip).toEqual([
      'Deposit not collected yet',
      'neutral',
    ]);
    expect(depositSettlement(base, 'ADMIN')!.lines).toContainEqual({
      label: 'Billed to the flat',
      value: '₹2,000',
    });
    const review = depositSettlement({
      ...base,
      depositStatus: 'HELD',
      damageChargedPaise: 0,
      damageDeductedPaise: 0,
      damage: { ...base.damage, status: 'PROPOSED', proposedPaise: 120000 },
    })!;
    expect(review.chip[0]).toBe('Deposit held: damage under review');
    expect(review.lines).toContainEqual({ label: 'Damage reported', value: '₹1,200' });
    const waived = depositSettlement({
      ...base,
      depositStatus: 'SETTLING',
      damageChargedPaise: 0,
      damageDeductedPaise: 0,
      damage: { ...base.damage, status: 'WAIVED' },
    })!;
    expect(waived.lines).toContainEqual({ label: 'To be refunded', value: '₹5,000' });
    expect(depositSettlement({ ...base, depositPaise: 0, depositStatus: 'NONE', damage: null })).toBeNull();
  });

  it('hides the actions without the create permission', async () => {
    show(<MyBookingsScreen />, { 'GET /me/bookings': list([booking()]) }, ['resident.amenities.view']);
    expect(await screen.findByText('Payment pending')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pay now' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  });
});
