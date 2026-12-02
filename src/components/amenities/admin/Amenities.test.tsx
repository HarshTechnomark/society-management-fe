import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AM_ALL,
  AM_FEATURES,
  AM_VIEW,
  amenityRaw,
  blackoutRaw,
  listItemRaw,
  pageOf,
  rulesRaw,
} from '@/test/amenitiesAdminFixtures';
import { err, mockApi, navigationMock, ok, resetAll, sampleMe } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { ToastProvider } from '@/components/ui/Toast';
import { visibleAdminNav } from '@/components/setup/AdminNav';
import { entitlementsStore } from '@/lib/entitlements';
import { mapAmenity } from '@/services/amenitiesAdminMappers';
import { AmenitiesScreen, BlackoutsScreen } from './AmenitiesScreen';
import {
  catalogueBody,
  catalogueErrors,
  emptyForm,
  formFromAmenity,
  rulesBody,
  rulesErrors,
  serverFieldKey,
} from './amenityForm';
import { blackoutBody, blackoutErrors } from './BlackoutsPanel';
import { rateText } from './format';

vi.mock('next/navigation', () => navigationMock());
beforeEach(() => resetAll());

const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const LOCATIONS = ok([{ id: 7, nodeType: 'AREA', name: 'Clubhouse', status: 'ACTIVE', children: [] }]);

describe('amenity form (pure)', () => {
  it('words the card price: free at a ₹0 member rate, per booking for one-price free duration', () => {
    expect(rateText('PER_HOUR', 150000, 'FREE_DURATION')).toBe('₹1,500/hour');
    expect(rateText('PER_SLOT', 150000, 'FREE_DURATION')).toBe('₹1,500/booking');
    expect(rateText('PER_SLOT', 120000, 'NIGHTLY')).toBe('₹1,200/night');
    expect(rateText('PER_SLOT', 10000, 'FIXED_SLOTS')).toBe('₹100/slot');
    expect(rateText('PER_SLOT', 0, 'FIXED_SLOTS')).toBe('Free');
  });
  it('round-trips an amenity into the 8.2 and 8.3 bodies', () => {
    const f = formFromAmenity(mapAmenity(amenityRaw()));
    const c = catalogueBody(f);
    expect(c).toMatchObject({
      name: 'Clubhouse hall',
      locationNodeId: 7,
      slotModel: 'FREE_DURATION',
      fixedSlots: null,
      slotGranularityMinutes: 30,
      bufferMinutes: 30,
      checkInTime: null,
    });
    expect(c.openingHours).toHaveLength(7);
    const r = rulesBody(f);
    expect(r).toMatchObject({
      memberRatePaise: 150000,
      guestRatePaise: 200000,
      depositPaise: 500000,
      weekendSurchargePct: '20.0000',
      maxBookingsPerUnitPerMonth: 2,
      maxBookingsPerUnitPerWeek: null,
    });
    expect(r.cancellationTiers[1]).toEqual({ minHoursBefore: 24, refundPct: '50.0000' });
    expect(catalogueErrors(f)).toEqual({});
    expect(rulesErrors(f)).toEqual({});
  });

  it('checks BR-18-4 to BR-18-7 before saving', () => {
    const f = { ...emptyForm(), name: 'X', capacity: '0', bookingMode: 'SHARED' as const };
    const e = catalogueErrors(f);
    expect(e.name).toBeTruthy();
    expect(e.capacity).toBeTruthy();
    expect(e.locationNodeId).toBeTruthy();
    expect(e.bookingMode).toMatch(/fixed slots/);
    const r = rulesErrors({
      ...emptyForm(),
      pricingModel: 'PER_HOUR',
      slotModel: 'FIXED_SLOTS',
      paymentMode: 'NONE',
      memberRate: '100',
      tiers: [
        { minHoursBefore: '24', refundPct: '50' },
        { minHoursBefore: '72', refundPct: '100' },
      ],
    });
    expect(r.pricingModel).toMatch(/free duration/);
    expect(r.paymentMode).toBeTruthy();
    expect(r.tiers).toBeTruthy();
  });

  it('sends only the fields of the slot model', () => {
    const f = { ...emptyForm(), slotModel: 'NIGHTLY' as const, bufferMinutes: '30' };
    const c = catalogueBody(f);
    expect(c.openingHours).toEqual([]);
    expect(c.checkInTime).toBe('12:00');
    expect(c.slotGranularityMinutes).toBeNull();
    expect(c.bufferMinutes).toBe(0);
  });

  it('maps server field names to form fields', () => {
    expect(serverFieldKey('rules.memberRatePaise')).toBe('memberRate');
    expect(serverFieldKey('fixedSlots[2].end')).toBe('fixedSlots.2');
    expect(serverFieldKey('cancellationTiers[0].refundPct')).toBe('tiers');
  });

  it('checks a blackout range and builds the body in UTC', () => {
    const now = Date.parse('2026-11-24T04:30:00.000Z');
    const e = blackoutErrors(
      {
        amenityId: '',
        kind: 'OTHER',
        title: 'ab',
        startAt: '2026-11-25T10:00',
        endAt: '2026-11-25T09:00',
        cancelExisting: true,
      },
      now,
    );
    expect(e.title).toBeTruthy();
    expect(e.endAt).toMatch(/after/);
    expect(
      blackoutErrors(
        {
          amenityId: '',
          kind: 'OTHER',
          title: 'Long',
          startAt: '2026-11-25T10:00',
          endAt: '2027-03-25T10:00',
          cancelExisting: true,
        },
        now,
      ).endAt,
    ).toMatch(/90 days/);
    expect(
      blackoutBody({
        amenityId: '',
        kind: 'MAINTENANCE',
        title: ' Pool closed ',
        startAt: '2026-12-01T10:00',
        endAt: '2026-12-01T18:00',
        cancelExisting: false,
      }),
    ).toEqual({
      amenityId: null,
      kind: 'MAINTENANCE',
      title: 'Pool closed',
      startAt: '2026-12-01T04:30:00.000Z',
      endAt: '2026-12-01T12:30:00.000Z',
      cancelExisting: false,
    });
  });
});

describe('Amenities list (11.1)', () => {
  it('shows cards with rate, type, upcoming count and no Add without the create key', async () => {
    signInAs(AM_VIEW, AM_FEATURES);
    mockApi({
      'GET /amenities': ok(
        [
          listItemRaw({ coverPhotoFileId: 812, coverPhotoUrl: '/f/812' }),
          listItemRaw({
            id: 21,
            name: 'Gym',
            amenityType: 'GYM',
            pricingModel: 'FREE',
            requiresApproval: false,
          }),
        ],
        'OK',
        pageOf(2),
      ),
    });
    wrap(<AmenitiesScreen />);
    const list = await screen.findByRole('list', { name: 'Amenities' });
    expect(within(list).getByText('Clubhouse hall')).toBeInTheDocument();
    expect(within(list).getByText('₹1,500/hour')).toBeInTheDocument();
    expect(within(list).getByText('Free')).toBeInTheDocument();
    expect(within(list).getByText('Party hall')).toBeInTheDocument();
    expect(within(list).getAllByText('6 upcoming')).toHaveLength(2);
    expect(within(list).getByText('Needs approval')).toBeInTheDocument();
    // cover photo on the card that has one; the letter tile on the other
    expect(
      within(list).getByRole('button', { name: 'Open Clubhouse hall' }).querySelector('img'),
    ).toHaveAttribute('src', '/f/812');
    expect(within(list).getByRole('button', { name: 'Open Gym' }).querySelector('img')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add amenity' })).not.toBeInTheDocument();
  });

  it('shows the empty state with Add, and filters by Inactive', async () => {
    signInAs(AM_ALL, AM_FEATURES);
    const api = mockApi({ 'GET /amenities': ok([], 'OK', pageOf(0)) });
    wrap(<AmenitiesScreen />);
    expect(
      await screen.findByText('No amenities yet. Add your clubhouse, gym or courts.'),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Add amenity' }).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: 'Inactive' }));
    await waitFor(() =>
      expect(new URL(String(api.fn.mock.calls.at(-1)?.[0])).searchParams.get('status')).toBe('INACTIVE'),
    );
  });

  it('shows skeleton cards, then the error with its reference', async () => {
    signInAs(AM_VIEW, AM_FEATURES);
    mockApi({ 'GET /amenities': err(500, 'INTERNAL_ERROR') });
    wrap(<AmenitiesScreen />);
    expect(screen.getAllByTestId('skeleton-card').length).toBe(3);
    expect(await screen.findByText('req_test')).toBeInTheDocument();
  });

  it('shows the upgrade card on 402', async () => {
    signInAs(AM_VIEW, []);
    mockApi({ 'GET /amenities': err(402, 'FEATURE_NOT_IN_PLAN') });
    wrap(<AmenitiesScreen />);
    expect(await screen.findByText(/Amenity booking is not/)).toBeInTheDocument();
  });

  it('Starter plan: no Add amenity above the plan card, even with the create key (browser test)', async () => {
    signInAs(AM_ALL, []);
    mockApi({ 'GET /amenities': err(402, 'FEATURE_NOT_IN_PLAN') });
    wrap(<AmenitiesScreen />);
    expect(await screen.findByText(/Amenity booking is not/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add amenity' })).not.toBeInTheDocument();
  });

  it('read-only after a downgrade (spec 2.2): the cards still list and open, but there is no Add amenity', async () => {
    signInAs(AM_ALL, []);
    entitlementsStore.set({
      planCode: 'STARTER',
      status: 'ACTIVE',
      generation: 1,
      features: [],
      readOnlyFeatures: ['amenities.amenity_catalogue'],
      flags: {},
    });
    mockApi({ 'GET /amenities': ok([listItemRaw()], 'OK', pageOf(1)) });
    wrap(<AmenitiesScreen />);
    const list = await screen.findByRole('list', { name: 'Amenities' });
    expect(within(list).getByText('Clubhouse hall')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add amenity' })).not.toBeInTheDocument();
  });
});

describe('Amenity editor (11.2)', () => {
  it('creates an amenity in one POST with its rules', async () => {
    signInAs(AM_ALL, AM_FEATURES);
    const api = mockApi({
      'GET /amenities': ok([], 'OK', pageOf(0)),
      'GET /locations': LOCATIONS,
      'POST /amenities': ok(amenityRaw({ id: 12, name: 'Gym' })),
      'GET /amenities/12': ok(amenityRaw({ id: 12, name: 'Gym' })),
    });
    wrap(<AmenitiesScreen />);
    await screen.findByText(/No amenities yet/);
    await userEvent.click(screen.getAllByRole('button', { name: 'Add amenity' })[0]);
    const drawer = await screen.findByRole('dialog', { name: 'Add amenity' });
    await userEvent.type(within(drawer).getByLabelText(/^Name/), 'Gym');
    await userEvent.type(within(drawer).getByLabelText(/Capacity/), '15');
    await waitFor(() =>
      expect(within(drawer).getAllByRole('option', { name: 'Clubhouse' }).length).toBeGreaterThan(0),
    );
    await userEvent.selectOptions(within(drawer).getByLabelText('Location'), '7');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Add amenity' }));
    await waitFor(() => expect(api.last('POST', '/amenities')).toBeTruthy());
    const body = api.last('POST', '/amenities')!.body as Record<string, unknown>;
    expect(body).toMatchObject({ name: 'Gym', capacity: 15, locationNodeId: 7, slotModel: 'FREE_DURATION' });
    expect(body.rules).toMatchObject({
      pricingModel: 'FREE',
      paymentMode: 'NONE',
      eligibleRelations: ['OWNER', 'TENANT', 'FAMILY'],
    });
    expect(await screen.findByRole('tab', { name: 'Blackouts' })).toBeInTheDocument();
  });

  it('jumps to the tab of the first error and blocks the call', async () => {
    signInAs(AM_ALL, AM_FEATURES);
    const api = mockApi({ 'GET /amenities': ok([], 'OK', pageOf(0)), 'GET /locations': LOCATIONS });
    wrap(<AmenitiesScreen />);
    await screen.findByText(/No amenities yet/);
    await userEvent.click(screen.getAllByRole('button', { name: 'Add amenity' })[0]);
    const drawer = await screen.findByRole('dialog', { name: 'Add amenity' });
    await userEvent.click(within(drawer).getByRole('tab', { name: 'Rules and pricing' }));
    await userEvent.click(within(drawer).getByRole('button', { name: 'Add amenity' }));
    expect(within(drawer).getByRole('tab', { name: 'Details' })).toHaveAttribute('aria-selected', 'true');
    expect(within(drawer).getByText('Name: 2 to 80 characters.')).toBeInTheDocument();
    expect(api.last('POST', '/amenities')).toBeUndefined();
  });

  it('saves the Details tab with the amenity version and shows the stale message with Reload', async () => {
    signInAs(AM_ALL, AM_FEATURES);
    const api = mockApi({
      'GET /amenities': ok([listItemRaw()], 'OK', pageOf(1)),
      'GET /amenities/11': ok(amenityRaw()),
      'GET /locations': LOCATIONS,
      'PATCH /amenities/11': [
        ok(amenityRaw({ name: 'Party hall', version: 4, affectedFutureBookings: 2 })),
        err(409, 'STALE_VERSION'),
      ],
    });
    wrap(<AmenitiesScreen />);
    await userEvent.click(await screen.findByRole('button', { name: 'Open Clubhouse hall' }));
    const drawer = await screen.findByRole('dialog', { name: 'Clubhouse hall' });
    const name = await within(drawer).findByLabelText(/^Name/);
    await userEvent.clear(name);
    await userEvent.type(name, 'Party hall');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Save details' }));
    await waitFor(() => expect(api.last('PATCH', '/amenities/11')).toBeTruthy());
    const body = api.last('PATCH', '/amenities/11')!.body as Record<string, unknown>;
    expect(body).toMatchObject({ name: 'Party hall', version: 3, capacity: 80 });
    expect(body.slotModel).toBeUndefined();
    expect(body.rules).toBeUndefined();
    expect(await screen.findByText(/2 future bookings no longer fit/)).toBeInTheDocument();
    await userEvent.click(within(drawer).getByRole('button', { name: 'Save details' }));
    expect(await within(drawer).findByText('Someone else changed this amenity. Reload')).toBeInTheDocument();
    expect(api.last('PATCH', '/amenities/11')!.body).toMatchObject({ version: 4 });
    expect(within(drawer).getByRole('button', { name: 'Reload' })).toBeInTheDocument();
  });

  it('PUTs the rules with the rules version and shows inline server errors', async () => {
    signInAs(AM_ALL, AM_FEATURES);
    const api = mockApi({
      'GET /amenities': ok([listItemRaw()], 'OK', pageOf(1)),
      'GET /amenities/11': ok(amenityRaw()),
      'GET /locations': LOCATIONS,
      'PUT /amenities/11/rules': [
        err(422, 'AMENITY_CONFIG_INVALID', [
          { field: 'rules.depositPaise', message: 'Deposit needs online payment' },
        ]),
        ok(rulesRaw({ version: 3 })),
      ],
    });
    wrap(<AmenitiesScreen />);
    await userEvent.click(await screen.findByRole('button', { name: 'Open Clubhouse hall' }));
    const drawer = await screen.findByRole('dialog', { name: 'Clubhouse hall' });
    await userEvent.click(await within(drawer).findByRole('tab', { name: 'Rules and pricing' }));
    await userEvent.click(within(drawer).getByRole('button', { name: 'Save rules' }));
    expect(await within(drawer).findAllByText('Deposit needs online payment')).not.toHaveLength(0);
    expect(api.last('PUT', '/amenities/11/rules')!.body).toMatchObject({
      version: 2,
      depositPaise: 500000,
      memberRatePaise: 150000,
    });
    await userEvent.click(within(drawer).getByRole('button', { name: 'Save rules' }));
    expect(await screen.findByText('Rules saved')).toBeInTheDocument();
  });

  it('locks plan fields: shared mode, waitlist and deposit without their keys', async () => {
    signInAs(AM_ALL, ['amenities.amenity_catalogue', 'amenities.slot_types']);
    mockApi({
      'GET /amenities': ok([listItemRaw()], 'OK', pageOf(1)),
      'GET /amenities/11': ok(amenityRaw()),
      'GET /locations': LOCATIONS,
    });
    wrap(<AmenitiesScreen />);
    await userEvent.click(await screen.findByRole('button', { name: 'Open Clubhouse hall' }));
    const drawer = await screen.findByRole('dialog', { name: 'Clubhouse hall' });
    await userEvent.click(await within(drawer).findByRole('tab', { name: 'Slots and hours' }));
    expect(within(drawer).getByRole('radio', { name: /Shared/ })).toBeDisabled();
    expect(within(drawer).getByRole('radio', { name: /Fixed slots/ })).toBeEnabled();
    await userEvent.click(within(drawer).getByRole('tab', { name: 'Rules and pricing' }));
    expect(within(drawer).getByRole('switch', { name: 'Waitlist when taken' })).toBeDisabled();
    expect(within(drawer).getByLabelText(/Refundable deposit/)).toBeDisabled();
  });

  it('builds fixed slots with Copy to all days', async () => {
    signInAs(AM_ALL, AM_FEATURES);
    mockApi({
      'GET /amenities': ok([listItemRaw()], 'OK', pageOf(1)),
      'GET /amenities/11': ok(
        amenityRaw({
          bookingMode: 'SHARED',
          slotModel: 'FIXED_SLOTS',
          fixedSlots: [{ days: [1], start: '06:00', end: '07:00' }],
          rules: rulesRaw({
            pricingModel: 'FREE',
            memberRatePaise: 0,
            guestRatePaise: 0,
            paymentMode: 'NONE',
            depositPaise: 0,
          }),
        }),
      ),
      'GET /locations': LOCATIONS,
    });
    wrap(<AmenitiesScreen />);
    await userEvent.click(await screen.findByRole('button', { name: 'Open Clubhouse hall' }));
    const drawer = await screen.findByRole('dialog', { name: 'Clubhouse hall' });
    await userEvent.click(await within(drawer).findByRole('tab', { name: 'Slots and hours' }));
    expect(within(drawer).getByRole('button', { name: 'Slot 1 Sun' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await userEvent.click(within(drawer).getByRole('button', { name: 'Copy to all days' }));
    expect(within(drawer).getByRole('button', { name: 'Slot 1 Sun' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await userEvent.click(within(drawer).getByRole('button', { name: 'Add slot' }));
    expect(within(drawer).getByRole('listitem', { name: 'Slot 2' })).toBeInTheDocument();
  });

  it('deactivates with a reason and deletes from the overflow menu', async () => {
    signInAs(AM_ALL, AM_FEATURES);
    const api = mockApi({
      'GET /amenities': ok([listItemRaw()], 'OK', pageOf(1)),
      'GET /amenities/11': ok(amenityRaw()),
      'GET /locations': LOCATIONS,
      'POST /amenities/11/status': ok(
        amenityRaw({
          status: 'INACTIVE',
          inactiveReason: 'Renovation work',
          activeFutureBookings: 3,
          version: 4,
        }),
      ),
      'DELETE /amenities/11': err(409, 'AMENITY_HAS_BOOKINGS'),
    });
    wrap(<AmenitiesScreen />);
    await userEvent.click(await screen.findByRole('button', { name: 'Open Clubhouse hall' }));
    const drawer = await screen.findByRole('dialog', { name: 'Clubhouse hall' });
    await userEvent.click(await within(drawer).findByRole('button', { name: 'More' }));
    await userEvent.click(within(drawer).getByRole('menuitem', { name: 'Deactivate' }));
    const modal = await screen.findByRole('dialog', { name: 'Deactivate amenity' });
    await userEvent.type(within(modal).getByLabelText(/Reason/), 'Renovation work');
    await userEvent.click(within(modal).getByRole('button', { name: 'Deactivate' }));
    await waitFor(() =>
      expect(api.last('POST', '/amenities/11/status')?.body).toEqual({
        status: 'INACTIVE',
        reason: 'Renovation work',
        version: 3,
      }),
    );
    expect(await screen.findByText(/3 future bookings still active/)).toBeInTheDocument();
    await userEvent.click(within(drawer).getByRole('button', { name: 'More' }));
    await userEvent.click(within(drawer).getByRole('menuitem', { name: 'Delete' }));
    const del = await screen.findByRole('dialog', { name: 'Delete amenity' });
    await userEvent.click(within(del).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText(/This amenity has bookings/)).toBeInTheDocument();
  });

  it('is read-only without the edit key (no save, no menu)', async () => {
    signInAs(AM_VIEW, AM_FEATURES);
    mockApi({
      'GET /amenities': ok([listItemRaw()], 'OK', pageOf(1)),
      'GET /amenities/11': ok(amenityRaw()),
      'GET /locations': LOCATIONS,
      'GET /amenities/blackouts': ok([blackoutRaw()], 'OK', pageOf(1)),
    });
    wrap(<AmenitiesScreen />);
    await userEvent.click(await screen.findByRole('button', { name: 'Open Clubhouse hall' }));
    const drawer = await screen.findByRole('dialog', { name: 'Clubhouse hall' });
    expect(await within(drawer).findByLabelText(/^Name/)).toBeDisabled();
    expect(within(drawer).queryByRole('button', { name: 'Save details' })).not.toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'More' })).not.toBeInTheDocument();
    await userEvent.click(within(drawer).getByRole('tab', { name: 'Blackouts' }));
    expect(await within(drawer).findByText('Deep cleaning')).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Add blackout' })).not.toBeInTheDocument();
  });
});

describe('Blackouts (11.4)', () => {
  // The fixtures use fixed dates in late November 2026; pin the clock so "past" checks stay stable.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-23T03:30:00.000Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('lists blackouts with kind, range and cancelled count', async () => {
    signInAs(AM_ALL, AM_FEATURES);
    mockApi({
      'GET /amenities': ok([listItemRaw()], 'OK', pageOf(1)),
      'GET /amenities/blackouts': ok(
        [
          blackoutRaw(),
          blackoutRaw({
            id: 42,
            amenityId: null,
            amenityName: null,
            kind: 'SOCIETY_EVENT',
            title: 'Annual day',
            cancelledCount: 0,
          }),
        ],
        'OK',
        pageOf(2),
      ),
    });
    wrap(<BlackoutsScreen />);
    const table = await screen.findByRole('table', { name: 'Blackouts' });
    expect(within(table).getByText('Deep cleaning')).toBeInTheDocument();
    expect(within(table).getByText('All amenities')).toBeInTheDocument();
    expect(within(table).getByText('Society event')).toBeInTheDocument();
    expect(within(table).getAllByRole('button', { name: 'Delete' })).toHaveLength(2);
  });

  it('adds a blackout showing the dry overlap count, then reports the overlapping bookings', async () => {
    signInAs([...AM_ALL, 'amenities.bookings.view'], AM_FEATURES);
    const api = mockApi({
      'GET /amenities': ok([listItemRaw()], 'OK', pageOf(1)),
      'GET /amenities/blackouts': ok([], 'OK', pageOf(0)),
      'GET /amenities/calendar': ok({
        bookings: [
          {
            id: 1,
            bookingNo: 'B1',
            amenityId: 11,
            status: 'CONFIRMED',
            startAt: '2026-12-01T05:00:00.000Z',
            endAt: '2026-12-01T07:00:00.000Z',
          },
          {
            id: 2,
            bookingNo: 'B2',
            amenityId: 11,
            status: 'CONFIRMED',
            startAt: '2026-12-01T14:00:00.000Z',
            endAt: '2026-12-01T15:00:00.000Z',
          },
        ],
        blackouts: [],
      }),
      'POST /amenities/blackouts': ok({ blackout: blackoutRaw(), overlappingBookings: 1 }),
    });
    wrap(<BlackoutsScreen />);
    await screen.findByText('No blackouts planned');
    await userEvent.click(screen.getAllByRole('button', { name: 'Add blackout' })[0]);
    const dialog = await screen.findByRole('dialog', { name: 'Add blackout' });
    await waitFor(() =>
      expect(within(dialog).getByRole('option', { name: 'Clubhouse hall' })).toBeInTheDocument(),
    );
    await userEvent.selectOptions(within(dialog).getByLabelText('Amenity'), '11');
    await userEvent.type(within(dialog).getByLabelText(/^Title/), 'Deep cleaning');
    const start = within(dialog).getByLabelText(/^Starts/);
    const end = within(dialog).getByLabelText(/^Ends/);
    await userEvent.clear(start);
    await userEvent.type(start, '2026-12-01T10:00');
    await userEvent.clear(end);
    await userEvent.type(end, '2026-12-01T18:00');
    expect(await within(dialog).findByText('1 booking overlap')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add blackout' }));
    await waitFor(() =>
      expect(api.last('POST', '/amenities/blackouts')?.body).toEqual({
        amenityId: 11,
        kind: 'MAINTENANCE',
        title: 'Deep cleaning',
        startAt: '2026-12-01T04:30:00.000Z',
        endAt: '2026-12-01T12:30:00.000Z',
        cancelExisting: true,
      }),
    );
    expect(await screen.findByText(/1 overlapping booking is being cancelled/)).toBeInTheDocument();
  });

  it('shortens a started blackout and maps BLACKOUT_STARTED on delete', async () => {
    signInAs(AM_ALL, AM_FEATURES);
    const started = blackoutRaw({ startAt: '2020-01-01T00:00:00.000Z', endAt: '2099-01-01T00:00:00.000Z' });
    const api = mockApi({
      'GET /amenities': ok([listItemRaw()], 'OK', pageOf(1)),
      'GET /amenities/blackouts': ok([started, blackoutRaw({ id: 43, title: 'Future' })], 'OK', pageOf(2)),
      'PATCH /amenities/blackouts/41': ok(started),
      'DELETE /amenities/blackouts/43': err(409, 'BLACKOUT_STARTED'),
    });
    wrap(<BlackoutsScreen />);
    const table = await screen.findByRole('table', { name: 'Blackouts' });
    expect(within(table).getAllByRole('button', { name: 'Delete' })).toHaveLength(1);
    await userEvent.click(within(table).getByRole('button', { name: 'Shorten' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit blackout' });
    const end = within(dialog).getByLabelText(/^Ends/);
    await userEvent.clear(end);
    await userEvent.type(end, '2098-01-01T05:30');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/amenities/blackouts/41')?.body).toEqual({
        endAt: '2098-01-01T00:00:00.000Z',
        version: 1,
      }),
    );
    const again = await screen.findByRole('table', { name: 'Blackouts' });
    await userEvent.click(within(again).getByRole('button', { name: 'Delete' }));
    const del = await screen.findByRole('dialog', { name: 'Delete blackout' });
    await userEvent.click(within(del).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText(/This blackout has started/)).toBeInTheDocument();
  });

  it('shows the plan card without the blackout key', async () => {
    signInAs(AM_ALL, ['amenities.amenity_catalogue']);
    mockApi({ 'GET /amenities': ok([listItemRaw()], 'OK', pageOf(1)) });
    wrap(<BlackoutsScreen />);
    expect(await screen.findByText(/Blackouts is not/)).toBeInTheDocument();
  });
});

describe('admin nav', () => {
  it('shows Amenities, Bookings and Blackouts by key and plan', () => {
    entitlementsStore.set(null);
    const me = sampleMe({
      permissions: ['amenities.amenities.view', 'amenities.bookings.view'],
      features: AM_FEATURES,
    });
    signInAs(me.permissions, AM_FEATURES);
    const group = visibleAdminNav(me).find(g => g.title === 'Amenities');
    expect(group?.items.map(i => i.label)).toEqual(['Amenities', 'Bookings', 'Blackouts']);
    const viewOnly = sampleMe({ permissions: ['amenities.bookings.view'], features: AM_FEATURES });
    expect(
      visibleAdminNav(viewOnly)
        .find(g => g.title === 'Amenities')
        ?.items.map(i => i.label),
    ).toEqual(['Bookings']);
  });
});
