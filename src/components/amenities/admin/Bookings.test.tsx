import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AM_FEATURES,
  BK_ALL,
  BK_VIEW,
  bookingDetailRaw,
  bookingRaw,
  listItemRaw,
  pageOf,
  quoteRaw,
  summaryRaw,
} from '@/test/amenitiesAdminFixtures';
import { detailRaw as approvalRaw } from '@/test/approvalsFixtures';
import { err, mockApi, navigationMock, ok, resetAll, search } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { ToastProvider } from '@/components/ui/Toast';
import { entitlementsStore } from '@/lib/entitlements';
import { adminBookingBody, adminBookingErrors, emptyAdminBooking } from './AdminBookingDialog';
import { blackoutsOn, bookingsOn, mondayOf } from './BookingCalendar';
import { damageErrors } from './BookingDrawer';
import { BookingsScreen } from './BookingsScreen';
import { bookingListQuery, initialBookingFilters } from './BookingsListTab';
import { SummaryTab, monthRange } from './SummaryTab';

vi.mock('next/navigation', () => navigationMock());
beforeEach(() => resetAll());

const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const WEEK = '2026-11-25'; // Wednesday; week Mon 23 – Sun 29 Nov
const calendar = (over: object = {}) => ({
  amenities: [
    { id: 11, name: 'Clubhouse hall', status: 'ACTIVE' },
    { id: 21, name: 'Gym', status: 'ACTIVE' },
  ],
  bookings: [
    {
      id: 9001,
      bookingNo: 'BKG/2026-27/000123',
      amenityId: 11,
      amenityName: 'Clubhouse hall',
      unitLabel: 'A-1203',
      bookedFor: 'UNIT',
      status: 'CONFIRMED',
      startAt: '2026-11-28T11:30:00.000Z',
      endAt: '2026-11-28T15:30:00.000Z',
      headcount: 40,
      slotLabel: '17:00–21:00',
    },
    {
      id: 9002,
      bookingNo: 'BKG/2026-27/000124',
      amenityId: 11,
      amenityName: 'Clubhouse hall',
      unitLabel: null,
      bookedFor: 'SOCIETY',
      status: 'CONFIRMED',
      startAt: '2026-11-26T12:30:00.000Z',
      endAt: '2026-11-26T15:30:00.000Z',
      headcount: 80,
      slotLabel: '18:00–21:00',
    },
  ],
  blackouts: [
    {
      id: 41,
      amenityId: null,
      kind: 'MAINTENANCE',
      title: 'Water tank cleaning',
      startAt: '2026-11-24T04:30:00.000Z',
      endAt: '2026-11-24T08:30:00.000Z',
    },
  ],
  ...over,
});
const lanes = () =>
  ok([listItemRaw(), listItemRaw({ id: 21, name: 'Gym', slotModel: 'FIXED_SLOTS' })], 'OK', pageOf(2));
const calRoutes = (extra: object = {}) => ({
  'GET /amenities': lanes(),
  'GET /amenities/calendar': ok(calendar()),
  ...extra,
});

describe('pure helpers', () => {
  it('works out the week, the lane bookings and society-wide blackouts', () => {
    expect(mondayOf('2026-11-25')).toBe('2026-11-23');
    expect(mondayOf('2026-11-23')).toBe('2026-11-23');
    expect(mondayOf('2026-11-29')).toBe('2026-11-23');
    const c = calendar();
    expect(bookingsOn(c.bookings as never, 11, '2026-11-28').map(b => b.id)).toEqual([9001]);
    expect(bookingsOn(c.bookings as never, 21, '2026-11-28')).toEqual([]);
    expect(blackoutsOn(c.blackouts as never, 21, '2026-11-24')).toHaveLength(1);
    expect(blackoutsOn(c.blackouts as never, 21, '2026-11-25')).toHaveLength(0);
  });

  it('maps list filters to the 8.10 query', () => {
    expect(bookingListQuery(initialBookingFilters)).toEqual({ page: 1, limit: 20 });
    expect(
      bookingListQuery({
        ...initialBookingFilters,
        status: 'HELD',
        from: '2026-11-01',
        to: '2026-11-30',
        q: ' A-1203 ',
        depositStatus: 'HELD',
        damageStatus: 'PROPOSED',
        amenityId: '11',
      }),
    ).toEqual({
      status: ['HELD'],
      amenityId: 11,
      from: '2026-11-01',
      to: '2026-11-30',
      depositStatus: 'HELD',
      damageStatus: 'PROPOSED',
      q: 'A-1203',
      page: 1,
      limit: 20,
    });
  });

  it('builds the admin booking body for a flat and for a society event', () => {
    const f = {
      ...emptyAdminBooking('11', '2026-11-28'),
      unitId: 51,
      startTime: '17:00',
      endTime: '21:00',
      headcount: '40',
      isForGuests: true,
      overrideRules: true,
      overrideReason: 'Committee decision',
    };
    expect(adminBookingErrors(f, 'FREE_DURATION')).toEqual({});
    expect(adminBookingBody(f, 'FREE_DURATION')).toEqual({
      amenityId: 11,
      bookedFor: 'UNIT',
      unitId: 51,
      date: '2026-11-28',
      startTime: '17:00',
      endTime: '21:00',
      headcount: 40,
      isForGuests: true,
      overrideRules: true,
      overrideReason: 'Committee decision',
    });
    const ev = { ...f, bookedFor: 'SOCIETY' as const, purpose: 'Diwali night' };
    expect(adminBookingBody(ev, 'FREE_DURATION')).toEqual({
      amenityId: 11,
      bookedFor: 'SOCIETY',
      date: '2026-11-28',
      startTime: '17:00',
      endTime: '21:00',
      headcount: 40,
      purpose: 'Diwali night',
    });
    expect(adminBookingBody({ ...f, nights: '3' }, 'NIGHTLY')).toMatchObject({ nights: 3 });
    expect(adminBookingBody({ ...f, nights: '3' }, 'NIGHTLY')).not.toHaveProperty('startTime');
    const bad = adminBookingErrors(
      { ...emptyAdminBooking(), startTime: '25:00', headcount: '0', overrideRules: true },
      'FREE_DURATION',
    );
    expect(Object.keys(bad).sort()).toEqual(
      ['amenityId', 'date', 'endTime', 'headcount', 'overrideReason', 'startTime', 'unitId'].sort(),
    );
    expect(
      adminBookingErrors({ ...emptyAdminBooking('11', '2026-11-28'), nights: '31' }, 'NIGHTLY').nights,
    ).toBe('Nights: 1 to 30.');
  });

  it('checks damage input and month ranges', () => {
    expect(damageErrors({ amount: '7000', note: 'Broken chair' })).toEqual({});
    expect(Object.keys(damageErrors({ amount: '0.5', note: 'x' }))).toEqual(['amount', 'note']);
    expect(monthRange('2026-11')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(monthRange('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(monthRange('2027-02')).toEqual({ from: '2027-02-01', to: '2027-02-28' });
  });
});

describe('Bookings calendar', () => {
  // The fixtures use fixed dates in late November 2026; pin the clock so "past" checks stay stable.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-23T03:30:00.000Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('draws a lane per amenity, coloured bookings and striped blackouts, and opens the drawer', async () => {
    signInAs(BK_VIEW, AM_FEATURES);
    const api = mockApi(calRoutes({ 'GET /bookings/9001': ok(bookingDetailRaw()) }));
    wrap(<BookingsScreen initialDate={WEEK} />);
    expect(await screen.findAllByTestId('cal-lane')).toHaveLength(2);
    // the lanes come with the calendar: no GET /amenities (the Accountant holds only amenities.bookings.view)
    expect(api.calls.some(c => c.method === 'GET' && c.path === '/amenities')).toBe(false);
    const cal = new URL(String(api.fn.mock.calls.find(c => String(c[0]).includes('/calendar'))?.[0]));
    expect(cal.searchParams.get('from')).toBe('2026-11-23');
    expect(cal.searchParams.get('to')).toBe('2026-11-29');
    // the society-wide blackout shows on both lanes, striped
    const stripes = screen.getAllByTestId('cal-blackout');
    expect(stripes).toHaveLength(2);
    expect(stripes[0].getAttribute('style')).toContain('repeating-linear-gradient');
    const event = screen.getByRole('button', { name: /000124 Society event/ });
    expect(event.className).toContain('#f6e7b8');
    const block = screen.getByRole('button', { name: /000123 A-1203 Confirmed/ });
    expect(block).toHaveTextContent('17:00–21:00');
    expect(block.className).toContain('bg-navy');
    // no booking rights: no empty-cell buttons, no New booking
    expect(screen.queryByRole('button', { name: /^Book Clubhouse/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New booking' })).not.toBeInTheDocument();
    await userEvent.click(block);
    const drawer = await screen.findByRole('dialog', { name: 'BKG/2026-27/000123' });
    expect(within(drawer).getByText('Diwali get-together')).toBeInTheDocument();
  });

  it('works for the Accountant, who cannot list amenities (403 on GET /amenities)', async () => {
    signInAs(BK_VIEW, AM_FEATURES);
    mockApi({
      'GET /amenities': err(403, 'PERMISSION_DENIED'),
      'GET /amenities/calendar': ok(calendar()),
    });
    wrap(<BookingsScreen initialDate={WEEK} />);
    const lanesShown = await screen.findAllByTestId('cal-lane');
    expect(lanesShown.map(l => within(l).getByRole('rowheader').textContent)).toEqual([
      'Clubhouse hall',
      'Gym',
    ]);
    expect(screen.queryByText('req_test')).not.toBeInTheDocument();
  });

  it('keeps a booked inactive amenity as a lane but offers no booking on it', async () => {
    signInAs([...BK_ALL, 'residents.units.view'], AM_FEATURES);
    mockApi(
      calRoutes({
        'GET /amenities/calendar': ok(
          calendar({
            amenities: [
              { id: 11, name: 'Clubhouse hall', status: 'INACTIVE' },
              { id: 21, name: 'Gym', status: 'ACTIVE' },
            ],
          }),
        ),
      }),
    );
    wrap(<BookingsScreen initialDate={WEEK} />);
    expect(await screen.findAllByTestId('cal-lane')).toHaveLength(2);
    expect(screen.getByRole('button', { name: /000123 A-1203 Confirmed/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Book Clubhouse hall/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Book Gym/ }).length).toBeGreaterThan(0);
  });

  it('says so when there are no amenities', async () => {
    signInAs(BK_VIEW, AM_FEATURES);
    mockApi({ 'GET /amenities/calendar': ok(calendar({ amenities: [], bookings: [], blackouts: [] })) });
    wrap(<BookingsScreen initialDate={WEEK} />);
    expect(await screen.findByText(/No active amenities/)).toBeInTheDocument();
  });

  it('moves a week ahead', async () => {
    signInAs(BK_VIEW, AM_FEATURES);
    const api = mockApi(calRoutes());
    wrap(<BookingsScreen initialDate={WEEK} />);
    await screen.findAllByTestId('cal-lane');
    await userEvent.click(screen.getByRole('button', { name: 'Next week' }));
    await waitFor(() => {
      const u = new URL(String(api.fn.mock.calls.at(-1)?.[0]));
      expect(u.pathname).toContain('/calendar');
      expect(u.searchParams.get('from')).toBe('2026-11-30');
    });
  });

  it('Starter plan: no New booking above the plan card, even with the create key (browser test)', async () => {
    signInAs(BK_ALL, []);
    mockApi({
      'GET /amenities/calendar': err(402, 'FEATURE_NOT_IN_PLAN'),
      'GET /amenities': err(402, 'FEATURE_NOT_IN_PLAN'),
    });
    wrap(<BookingsScreen initialDate={WEEK} />);
    expect(
      await screen.findByText(/not available in your plan|not part of your current plan/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New booking' })).not.toBeInTheDocument();
  });

  it('read-only after a downgrade (spec 2.2): the calendar shows, without New booking or empty-cell booking', async () => {
    signInAs(BK_ALL, []);
    entitlementsStore.set({
      planCode: 'STARTER',
      status: 'ACTIVE',
      generation: 1,
      features: [],
      readOnlyFeatures: ['amenities.amenity_catalogue'],
      flags: {},
    });
    mockApi(calRoutes());
    wrap(<BookingsScreen initialDate={WEEK} />);
    expect(await screen.findAllByTestId('cal-lane')).toHaveLength(2);
    expect(screen.getByRole('button', { name: /000123 A-1203 Confirmed/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New booking' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Book Clubhouse/ })).not.toBeInTheDocument();
  });

  it('shows the upgrade card on a 402 and the request id on other errors', async () => {
    signInAs(BK_VIEW, []);
    mockApi({ 'GET /amenities/calendar': err(402, 'FEATURE_NOT_IN_PLAN') });
    const { unmount } = wrap(<BookingsScreen initialDate={WEEK} />);
    expect(
      await screen.findByText(/not available in your plan|not part of your current plan/),
    ).toBeInTheDocument();
    unmount();
    mockApi({ 'GET /amenities/calendar': err(500, 'INTERNAL_ERROR') });
    wrap(<BookingsScreen initialDate={WEEK} />);
    expect(await screen.findByText('req_test')).toBeInTheDocument();
  });

  it('books a flat from an empty day with a price check (UNIT body)', async () => {
    signInAs([...BK_ALL, 'residents.units.view'], AM_FEATURES);
    const api = mockApi(
      calRoutes({
        'GET /amenities/11': ok({
          ...listItemRaw(),
          slotModel: 'FREE_DURATION',
          openingHours: [],
          rules: null,
        }),
        'GET /residents/units': ok([{ unitId: 51, unitLabel: 'A-1203' }], 'OK', pageOf(1)),
        'POST /bookings/quote': ok(quoteRaw()),
        'POST /bookings': ok(
          { booking: bookingRaw(), checkout: null, paymentError: null },
          'Booking confirmed',
        ),
      }),
    );
    wrap(<BookingsScreen initialDate={WEEK} />);
    await screen.findAllByTestId('cal-lane');
    const bookBtns = screen.getAllByRole('button', { name: /^Book Clubhouse hall on/ });
    await userEvent.click(bookBtns[bookBtns.length - 2]); // Saturday 28 Nov
    const dlg = await screen.findByRole('dialog', { name: 'New booking' });
    await waitFor(() => expect(within(dlg).getByLabelText(/^Amenity/)).toHaveValue('11'));
    expect(within(dlg).getByLabelText(/^Date/)).toHaveValue('2026-11-28');
    await userEvent.type(within(dlg).getByLabelText(/Search flat/), 'A-12');
    await waitFor(() => expect(within(dlg).getByRole('option', { name: 'A-1203' })).toBeInTheDocument());
    await userEvent.selectOptions(within(dlg).getByLabelText(/^Flat/), '51');
    await userEvent.type(within(dlg).getByLabelText(/Start time/), '17:00');
    await userEvent.type(within(dlg).getByLabelText(/End time/), '21:00');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Check price' }));
    expect(await within(dlg).findByTestId('quote')).toHaveTextContent('₹13,496');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Book' }));
    await waitFor(() =>
      expect(api.last('POST', '/bookings')?.body).toEqual({
        amenityId: 11,
        bookedFor: 'UNIT',
        unitId: 51,
        date: '2026-11-28',
        startTime: '17:00',
        endTime: '21:00',
        headcount: 1,
      }),
    );
    const call = api.fn.mock.calls.find(
      c => String(c[0]).endsWith('/bookings') && (c[1] as RequestInit)?.method === 'POST',
    );
    expect(((call?.[1] as RequestInit).headers as Record<string, string>)['Idempotency-Key']).toBeTruthy();
    expect(await screen.findByText('Booking confirmed')).toBeInTheDocument();
  });

  it('shows quote problems and books a society event without a flat', async () => {
    signInAs(BK_ALL, AM_FEATURES);
    const api = mockApi(
      calRoutes({
        'GET /amenities/11': ok({
          ...listItemRaw(),
          slotModel: 'FREE_DURATION',
          openingHours: [],
          rules: null,
        }),
        'POST /bookings/quote': ok(
          quoteRaw({
            available: false,
            problems: [{ code: 'BOOKING_SLOT_TAKEN', message: 'This time is already booked.' }],
          }),
        ),
        'POST /bookings': ok(
          { booking: bookingRaw({ bookedFor: 'SOCIETY', unitId: null }) },
          'Booking confirmed',
        ),
      }),
    );
    wrap(<BookingsScreen initialDate={WEEK} />);
    await userEvent.click(await screen.findByRole('button', { name: 'New booking' }));
    const dlg = await screen.findByRole('dialog', { name: 'New booking' });
    await waitFor(() =>
      expect(within(dlg).getByRole('option', { name: 'Clubhouse hall' })).toBeInTheDocument(),
    );
    await userEvent.selectOptions(within(dlg).getByLabelText(/^Amenity/), '11');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Society event' }));
    expect(within(dlg).queryByLabelText(/Search flat/)).not.toBeInTheDocument();
    expect(within(dlg).queryByRole('switch', { name: 'Override booking rules' })).not.toBeInTheDocument();
    await userEvent.type(within(dlg).getByLabelText(/^Date/), '2026-11-28');
    await userEvent.type(within(dlg).getByLabelText(/Start time/), '18:00');
    await userEvent.type(within(dlg).getByLabelText(/End time/), '21:00');
    await userEvent.type(within(dlg).getByLabelText(/^Purpose/), 'Diwali night');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Check price' }));
    expect(await within(dlg).findByText('This time is already booked.')).toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Book' }));
    await waitFor(() =>
      expect(api.last('POST', '/bookings')?.body).toEqual({
        amenityId: 11,
        bookedFor: 'SOCIETY',
        date: '2026-11-28',
        startTime: '18:00',
        endTime: '21:00',
        headcount: 1,
        purpose: 'Diwali night',
      }),
    );
  });
});

describe('Bookings list', () => {
  it('lists rows, maps filters and hides Export without the key', async () => {
    signInAs(BK_VIEW, AM_FEATURES);
    search.current = new URLSearchParams('tab=list');
    const api = mockApi({
      'GET /amenities': lanes(),
      'GET /bookings': ok(
        [
          bookingRaw(),
          bookingRaw({
            id: 9002,
            bookingNo: 'BKG/2026-27/000124',
            bookedFor: 'SOCIETY',
            unitId: null,
            unitLabel: null,
            depositStatus: 'NONE',
          }),
        ],
        'OK',
        pageOf(2),
      ),
    });
    wrap(<BookingsScreen />);
    const table = await screen.findByRole('table', { name: 'Bookings' });
    expect(within(table).getByText('BKG/2026-27/000123')).toBeInTheDocument();
    expect(within(table).getByText('Society event')).toBeInTheDocument();
    expect(within(table).getAllByText('₹8,496')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Export CSV' })).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText(/^Status/), 'PENDING_APPROVAL');
    await userEvent.type(screen.getByLabelText(/^From/), '2026-11-01');
    await userEvent.type(screen.getByLabelText(/^Search/), 'A-1203');
    await waitFor(() => {
      const u = new URL(
        String(api.fn.mock.calls.filter(c => String(c[0]).includes('/bookings?')).at(-1)?.[0]),
      );
      expect(u.searchParams.get('status')).toBe('PENDING_APPROVAL');
      expect(u.searchParams.get('from')).toBe('2026-11-01');
      expect(u.searchParams.get('q')).toBe('A-1203');
    });
  });

  it('fills the Amenity filter from the calendar lanes for the Accountant (no GET /amenities)', async () => {
    signInAs(BK_VIEW, AM_FEATURES);
    search.current = new URLSearchParams('tab=list');
    const api = mockApi({
      'GET /amenities': err(403, 'PERMISSION_DENIED'),
      'GET /amenities/calendar': ok(calendar()),
      'GET /bookings': ok([bookingRaw()], 'OK', pageOf(1)),
    });
    wrap(<BookingsScreen />);
    const filter = await screen.findByLabelText(/^Amenity/);
    await waitFor(() => expect(within(filter).getByRole('option', { name: 'Gym' })).toBeInTheDocument());
    expect(within(filter).getByRole('option', { name: 'Clubhouse hall' })).toBeInTheDocument();
    expect(api.calls.some(c => c.method === 'GET' && c.path === '/amenities')).toBe(false);
  });

  it('exports CSV with the export key', async () => {
    signInAs(BK_ALL, AM_FEATURES);
    search.current = new URLSearchParams('tab=list');
    mockApi({ 'GET /amenities': lanes(), 'GET /bookings': ok([bookingRaw()], 'OK', pageOf(1)) });
    wrap(<BookingsScreen />);
    expect(await screen.findByRole('button', { name: 'Export CSV' })).toBeInTheDocument();
  });
});

describe('Booking drawer', () => {
  const open = async (detail: object, extra: object = {}, perms = BK_ALL) => {
    signInAs(perms, AM_FEATURES);
    search.current = new URLSearchParams('tab=list&booking=9001');
    const api = mockApi({
      'GET /amenities': lanes(),
      'GET /bookings': ok([bookingRaw()], 'OK', pageOf(1)),
      'GET /bookings/9001': ok(bookingDetailRaw(detail)),
      ...extra,
    });
    wrap(<BookingsScreen />);
    const drawer = await screen.findByRole('dialog', { name: 'BKG/2026-27/000123' });
    await within(drawer).findByTestId('money-block');
    return { api, drawer };
  };

  it('lists timeline entries of the same minute oldest first (browser test: out of order)', async () => {
    const { drawer } = await open({
      timeline: [
        { at: '2026-11-20T05:00:50.000Z', label: 'Confirmed', byName: null, note: null },
        { at: '2026-11-20T05:00:05.000Z', label: 'Booked', byName: 'Neha Shah', note: null },
      ],
    });
    const items = within(within(drawer).getByRole('list', { name: 'Timeline' })).getAllByRole('listitem');
    expect(items.map(i => i.querySelector('.font-semibold')?.textContent)).toEqual(['Booked', 'Confirmed']);
  });

  it('shows the money block, approval, timeline and only the allowed actions', async () => {
    const { drawer } = await open({});
    const money = within(drawer).getByTestId('money-block');
    expect(money).toHaveTextContent('₹7,200');
    expect(money).toHaveTextContent('INV/2026-27/000501 · ₹8,496');
    expect(money).toHaveTextContent('received ₹5,000');
    expect(within(drawer).getAllByText('Approved').length).toBeGreaterThan(0);
    expect(within(drawer).getByRole('list', { name: 'Timeline' })).toHaveTextContent('Rajesh Kulkarni');
    const actions = within(drawer).getByRole('group', { name: 'Actions' });
    expect(
      within(actions)
        .getAllByRole('button')
        .map(b => b.textContent),
    ).toEqual(['Cancel booking', 'Check in', 'Record damage']);
  });

  it('shows the approval history and links to the approval request (11.3)', async () => {
    const { api, drawer } = await open(
      { approvalRequestId: 5012 },
      { 'GET /approvals/5012': ok(approvalRaw()) },
      [...BK_ALL, 'approvals.inbox.view'],
    );
    const history = await within(drawer).findByRole('region', { name: 'Approval history' });
    expect(await within(history).findByTestId('approval-timeline')).toHaveTextContent('Matches contract');
    expect(within(history).getByRole('link', { name: 'Open the approval request' })).toHaveAttribute(
      'href',
      '/admin/approvals/5012',
    );
    expect(api.last('GET', '/approvals/5012')).toBeTruthy();
  });

  it('shows only the approval status without the approvals permission', async () => {
    const { api, drawer } = await open({ approvalRequestId: 5012 });
    expect(within(drawer).getAllByText('Approved').length).toBeGreaterThan(0);
    expect(within(drawer).queryByRole('region', { name: 'Approval history' })).not.toBeInTheDocument();
    expect(within(drawer).queryByRole('link', { name: 'Open the approval request' })).not.toBeInTheDocument();
    expect(api.last('GET', '/approvals/5012')).toBeUndefined();
  });

  it('shows the deposit settlement rows: deducted, billed to the flat and refunded', async () => {
    const { drawer } = await open({
      status: 'COMPLETED',
      depositStatus: 'REFUNDED',
      depositRefundedPaise: 380000,
      depositSettleRequestedAt: '2026-11-29T10:00:00.000Z',
      damageStatus: 'CHARGED',
      damageProposedPaise: 120000,
      damageChargedPaise: 120000,
      damageDeductedPaise: 120000,
      damage: { status: 'CHARGED', proposedPaise: 120000, note: 'Chair', photos: [] },
      allowedActions: [],
    });
    const block = within(drawer).getByTestId('settlement-block');
    const row = (label: string) => within(block).getByText(label).nextElementSibling?.textContent;
    expect(row('Deposit')).toBe('₹5,000');
    expect(row('Damage charged')).toBe('₹1,200');
    expect(row('Deducted from deposit')).toBe('₹1,200');
    expect(row('Refunded')).toBe('₹3,800');
    expect(within(block).getByText('Refund raised')).toBeInTheDocument();
    expect(within(block).queryByText('Billed to the flat')).not.toBeInTheDocument();
  });

  it('shows a forfeited deposit as kept, not as refunded ₹0', async () => {
    const { drawer } = await open({
      status: 'COMPLETED',
      depositStatus: 'FORFEITED',
      depositRefundedPaise: 0,
      damageStatus: 'CHARGED',
      damageProposedPaise: 700000,
      damageChargedPaise: 700000,
      damageDeductedPaise: 500000,
      damage: { status: 'CHARGED', proposedPaise: 700000, note: 'Table burnt', photos: [] },
      allowedActions: [],
    });
    const block = within(drawer).getByTestId('settlement-block');
    const row = (label: string) => within(block).getByText(label).nextElementSibling?.textContent;
    expect(within(drawer).getByText('Deposit kept for damage')).toBeInTheDocument();
    expect(row('Billed to the flat')).toBe('₹2,000');
    expect(row('Forfeited')).toBe('₹5,000 kept by the society');
    expect(within(block).queryByText('Refunded')).not.toBeInTheDocument();
    expect(block).not.toHaveTextContent('₹0');
  });

  it('shows the damage photos from the detail', async () => {
    const { drawer } = await open({
      damageStatus: 'PROPOSED',
      damageProposedPaise: 120000,
      damage: {
        status: 'PROPOSED',
        proposedPaise: 120000,
        note: 'Broken chair',
        photos: [
          { fileId: 1, url: '/f/1' },
          { fileId: 2, url: '/f/2' },
        ],
      },
    });
    expect(within(drawer).getByRole('img', { name: 'Damage photo 1' })).toHaveAttribute('src', '/f/1');
    expect(within(drawer).getByRole('img', { name: 'Damage photo 2' })).toHaveAttribute('src', '/f/2');
  });

  it('hides edit actions from a view-only user', async () => {
    const { drawer } = await open({}, {}, BK_VIEW);
    expect(within(drawer).queryByRole('group', { name: 'Actions' })).not.toBeInTheDocument();
  });

  it('cancels with a reason, refund mode and version, with an idempotency key', async () => {
    const { api, drawer } = await open(
      {},
      {
        'POST /bookings/9001/cancel': ok({
          id: 9001,
          status: 'CANCELLED',
          refundPct: '50.0000',
          creditedPaise: 424800,
          depositStatus: 'HELD',
          version: 5,
        }),
      },
    );
    await userEvent.click(within(drawer).getByRole('button', { name: 'Cancel booking' }));
    const dlg = await screen.findByRole('dialog', { name: 'Cancel booking' });
    await userEvent.click(within(dlg).getByLabelText('As per policy'));
    await userEvent.type(within(dlg).getByLabelText(/Reason/), 'Hall needed for AGM');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Cancel booking' }));
    await waitFor(() =>
      expect(api.last('POST', '/bookings/9001/cancel')?.body).toEqual({
        reason: 'Hall needed for AGM',
        refundMode: 'POLICY',
        version: 4,
      }),
    );
    const call = api.fn.mock.calls.find(c => String(c[0]).includes('/cancel'));
    expect(((call?.[1] as RequestInit).headers as Record<string, string>)['Idempotency-Key']).toBeTruthy();
    expect(await screen.findByText('Booking cancelled. ₹4,248 credited to the flat.')).toBeInTheDocument();
  });

  it('records damage in paise and checks in with a headcount', async () => {
    const { api, drawer } = await open(
      {},
      {
        'POST /bookings/9001/damage': ok(bookingRaw({ damageStatus: 'PROPOSED' })),
        'POST /bookings/9001/check-in': ok(bookingRaw({ status: 'CHECKED_IN' })),
      },
    );
    await userEvent.click(within(drawer).getByRole('button', { name: 'Record damage' }));
    let dlg = await screen.findByRole('dialog', { name: 'Record damage' });
    expect(within(dlg).getByLabelText(/Photos/)).toHaveAttribute('capture', 'environment');
    await userEvent.type(within(dlg).getByLabelText(/Amount/), '7000');
    await userEvent.type(within(dlg).getByLabelText(/Note/), 'Two chairs broken');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Record damage' }));
    await waitFor(() =>
      expect(api.last('POST', '/bookings/9001/damage')?.body).toEqual({
        amountPaise: 700000,
        note: 'Two chairs broken',
        version: 4,
      }),
    );
    await userEvent.click(await within(drawer).findByRole('button', { name: 'Check in' }));
    dlg = await screen.findByRole('dialog', { name: 'Check in' });
    await userEvent.type(within(dlg).getByLabelText(/People who arrived/), '35');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Check in' }));
    await waitFor(() =>
      expect(api.last('POST', '/bookings/9001/check-in')?.body).toEqual({ actualHeadcount: 35, version: 4 }),
    );
  });

  it('shows the maker-checker message when the recorder decides the damage', async () => {
    const { api, drawer } = await open(
      { damageStatus: 'PROPOSED', damageProposedPaise: 700000, allowedActions: ['DECIDE_DAMAGE'] },
      { 'POST /bookings/9001/damage/decide': err(409, 'MAKER_CHECKER_VIOLATION') },
    );
    await userEvent.click(within(drawer).getByRole('button', { name: 'Decide damage' }));
    const dlg = await screen.findByRole('dialog', { name: 'Decide damage' });
    expect(within(dlg).getByLabelText(/Amount/)).toHaveValue('7000');
    await userEvent.type(within(dlg).getByLabelText(/Reason/), 'Chairs replaced');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save decision' }));
    await waitFor(() =>
      expect(api.last('POST', '/bookings/9001/damage/decide')?.body).toEqual({
        decision: 'CHARGE',
        amountPaise: 700000,
        reason: 'Chairs replaced',
        version: 4,
      }),
    );
    expect(
      await screen.findByText('The person who recorded the damage cannot decide it. Ask another approver.'),
    ).toBeInTheDocument();
  });

  it('releases the deposit with a reason', async () => {
    const { api, drawer } = await open(
      { status: 'COMPLETED', allowedActions: ['RELEASE_DEPOSIT'] },
      { 'POST /bookings/9001/release-deposit': ok(bookingRaw({ depositStatus: 'SETTLING' })) },
    );
    await userEvent.click(within(drawer).getByRole('button', { name: 'Release deposit' }));
    const dlg = await screen.findByRole('dialog', { name: 'Release deposit' });
    expect(within(dlg).getByLabelText(/Reason/)).toHaveAttribute('maxlength', '300');
    await userEvent.type(within(dlg).getByLabelText(/Reason/), 'No damage found');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Release deposit' }));
    await waitFor(() =>
      expect(api.last('POST', '/bookings/9001/release-deposit')?.body).toEqual({
        reason: 'No damage found',
        version: 4,
      }),
    );
  });

  it('asks to reload on STALE_VERSION', async () => {
    const { drawer } = await open(
      { status: 'CHECKED_IN', allowedActions: ['CHECK_OUT'] },
      { 'POST /bookings/9001/check-out': err(409, 'STALE_VERSION') },
    );
    await userEvent.click(within(drawer).getByRole('button', { name: 'Check out' }));
    expect(await within(drawer).findByText(/Someone else changed this booking. Reload/)).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: 'Reload' })).toBeInTheDocument();
  });

  it('shows not found for a missing booking', async () => {
    signInAs(BK_ALL, AM_FEATURES);
    search.current = new URLSearchParams('tab=list&booking=9001');
    mockApi({
      'GET /amenities': lanes(),
      'GET /bookings': ok([], 'OK', pageOf(0)),
      'GET /bookings/9001': err(404, 'BOOKING_NOT_FOUND'),
    });
    wrap(<BookingsScreen />);
    expect(await screen.findByText('Not found')).toBeInTheDocument();
    expect(screen.getByText('This booking no longer exists.')).toBeInTheDocument();
  });
});

describe('Summary tab', () => {
  it('shows rows and the total row for the month', async () => {
    signInAs(BK_VIEW, AM_FEATURES);
    const api = mockApi({ 'GET /amenities/reports/summary': ok(summaryRaw()) });
    wrap(<SummaryTab initialMonth="2026-11" />);
    const table = await screen.findByRole('table', { name: 'Bookings summary' });
    const total = within(table).getByRole('rowheader', { name: 'Total' }).closest('tr')!;
    expect(total).toHaveTextContent('34');
    expect(total).toHaveTextContent('44.5');
    expect(total).toHaveTextContent('₹16,992');
    const u = new URL(String(api.fn.mock.calls[0][0]));
    expect(u.searchParams.get('from')).toBe('2026-11-01');
    expect(u.searchParams.get('to')).toBe('2026-11-30');
  });

  it('shows the plan card when the report key is missing', async () => {
    signInAs(
      BK_VIEW,
      AM_FEATURES.filter(k => k !== 'amenities.booking_revenue_report'),
    );
    search.current = new URLSearchParams('tab=summary');
    mockApi({});
    wrap(<BookingsScreen />);
    expect(await screen.findByText(/booking revenue report/i)).toBeInTheDocument();
  });

  it('shows the plan card on a 402 from the report', async () => {
    signInAs(BK_VIEW, AM_FEATURES);
    mockApi({ 'GET /amenities/reports/summary': err(402, 'FEATURE_NOT_IN_PLAN') });
    wrap(<SummaryTab initialMonth="2026-11" />);
    expect(await screen.findByText(/booking revenue report/i)).toBeInTheDocument();
  });
});
