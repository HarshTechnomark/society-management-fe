import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { ApiError } from '@/lib/apiClient';
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { boardRaw, guestRaw, insideEntryRaw, pageOf } from '@/test/parkingViolationsFixtures';
import { BookGuestParkingScreen } from './BookGuestParkingScreen';
import { GateGuestParkingScreen } from './GateGuestParkingScreen';
import { GuestParkingTab } from './GuestParkingTab';
import { gateCheckInError, istInstant, timeLeft } from './format';

vi.mock('next/navigation', () => navigationMock());

type Routes = Parameters<typeof mockApi>[0];
const VISITOR = 'parking.visitor_parking';
function show(ui: React.ReactElement, routes: Routes, perms: string[], features: string[]) {
  signInAs(perms, features);
  const api = mockApi(routes);
  render(<ToastProvider>{ui}</ToastProvider>);
  return api;
}
beforeEach(resetAll);

describe('guest parking helpers', () => {
  it('counts time left and over', () => {
    const now = Date.parse('2026-11-16T10:00:00Z');
    expect(timeLeft('2026-11-16T12:15:00Z', now)).toEqual({ text: '2 h 15 min left', over: false });
    expect(timeLeft('2026-11-16T09:20:00Z', now)).toEqual({ text: '40 min over', over: true });
  });
  it('turns an India date and time into a UTC instant', () => {
    expect(istInstant('2026-11-16', '18:00')).toBe('2026-11-16T12:30:00.000Z');
    expect(istInstant('2026-11-16', '')).toBeNull();
  });
});

describe('admin Guest parking tab (11.1)', () => {
  it('lists the three sections and checks a guest out with the fee in the toast', async () => {
    signInAs(['parking.slots.view', 'parking.slots.edit'], [VISITOR]);
    const calls: { path: string; status: string | null; from: string | null; body?: unknown }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const u = new URL(url);
        const path = u.pathname.replace(/^\/api\/v1/, '');
        const status = u.searchParams.get('status');
        calls.push({
          path,
          status,
          from: u.searchParams.get('from'),
          body: init?.body ? JSON.parse(String(init.body)) : undefined,
        });
        const data =
          path === '/parking/summary'
            ? { guest: { total: 6, occupied: 1 } }
            : path.endsWith('/check-out')
              ? guestRaw({ status: 'ENDED', oneTimeChargePaise: 10000 })
              : status === 'ACTIVE'
                ? [guestRaw({ guestEndsAt: new Date(Date.now() - 30 * 60_000).toISOString() })]
                : status === 'SCHEDULED'
                  ? [guestRaw({ id: 9200, status: 'SCHEDULED', slotCode: 'G-04', guestName: 'Meera Shah' })]
                  : [
                      guestRaw({
                        id: 9100,
                        status: 'ENDED',
                        oneTimeChargePaise: 10000,
                        guestCheckedOutAt: new Date().toISOString(),
                      }),
                    ];
        return {
          ok: true,
          status: 200,
          headers: new Headers(),
          json: async () => ({ success: true, data, pagination: pageOf([1]) }),
        } as unknown as Response;
      }),
    );
    render(
      <ToastProvider>
        <GuestParkingTab />
      </ToastProvider>,
    );
    const parked = await screen.findByRole('list', { name: 'Parked now' });
    expect(parked).toHaveTextContent('G-03');
    expect(parked).toHaveTextContent('Kunal Mehta · GJ01CD5678');
    expect(parked).toHaveTextContent('30 min over');
    expect(await screen.findByRole('list', { name: 'Today’s bookings' })).toHaveTextContent('Meera Shah');
    expect(await screen.findByRole('list', { name: 'Guest parking history' })).toHaveTextContent('Fee ₹100');
    const today = todayIST();
    const scheduled = calls.find(c => c.status === 'SCHEDULED');
    expect(scheduled?.from).toBe(today);
    await userEvent.click(within(parked).getByRole('button', { name: 'Check out G-03' }));
    expect(await screen.findByText('Checked out. Overstay fee ₹100 billed to B-0402.')).toBeInTheDocument();
    expect(calls.find(c => c.path === '/parking/guest-sessions/9188/check-out')?.body).toEqual({
      version: 2,
    });
  });

  it('says how to add guest slots when there are none', async () => {
    show(
      <GuestParkingTab />,
      {
        'GET /parking/summary': ok({ guest: { total: 0, occupied: 0 } }),
        'GET /parking/guest-sessions': ok([], 'OK', { pagination: pageOf([]) }),
      },
      ['parking.slots.view'],
      [VISITOR],
    );
    expect(await screen.findByText('Mark slots with usage Guest in Slots.')).toBeInTheDocument();
  });
});

describe('guard Guest parking (11.3)', () => {
  const GUARD = ['gate.visitors.view', 'gate.visitors.create', 'gate.visitors.edit'];

  it('shows free slots, parked guests with overstay and today’s bookings, without phones', async () => {
    show(<GateGuestParkingScreen />, { 'GET /gate/parking/guest-slots': ok(boardRaw()) }, GUARD, [VISITOR]);
    const free = await screen.findByRole('list', { name: 'Free guest slots' });
    expect(free).toHaveTextContent('G-01');
    const parked = screen.getByRole('list', { name: 'Parked guests' });
    expect(parked).toHaveTextContent('GJ01CD5678');
    expect(parked).toHaveTextContent('40 min over');
    expect(screen.getByRole('list', { name: 'Booked for today' })).toHaveTextContent('Meera Shah');
    expect(document.body).not.toHaveTextContent('98XXXXX');
  });

  it('parks a visitor from the entries inside, with the class and hours, and shows the slot', async () => {
    const api = show(
      <GateGuestParkingScreen />,
      {
        'GET /gate/parking/guest-slots': ok(boardRaw()),
        'GET /gate/visitors/entries': ok([insideEntryRaw()], 'OK', { pagination: pageOf([1]) }),
        'POST /gate/parking/guest-sessions': ok(guestRaw({ slotCode: 'G-02' })),
      },
      GUARD,
      [VISITOR],
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Park a guest' }));
    const inside = await screen.findByRole('list', { name: 'Visitors inside' });
    await userEvent.click(within(inside).getByRole('button', { name: /Kunal Mehta/ }));
    const form = screen.getByRole('form', { name: 'Guest check-in' });
    expect(within(form).getByLabelText(/Vehicle number/)).toHaveValue('GJ01CD5678');
    await userEvent.selectOptions(within(form).getByLabelText('Vehicle'), 'TWO_WHEELER');
    await userEvent.selectOptions(within(form).getByLabelText('Slot'), '82');
    await userEvent.type(within(form).getByLabelText(/Hours/), '3');
    await userEvent.click(within(form).getByRole('button', { name: 'Check in' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Park in G-02');
    expect(api.last('POST', '/gate/parking/guest-sessions')?.body).toEqual({
      visitorEntryId: 5001,
      hostUnitId: 77,
      regNo: 'GJ01CD5678',
      guestName: 'Kunal Mehta',
      vehicleClass: 'TWO_WHEELER',
      hours: 3,
      slotId: 82,
    });
  });

  it('activates a booking of today instead of a new slot', async () => {
    const api = show(
      <GateGuestParkingScreen />,
      {
        'GET /gate/parking/guest-slots': ok(boardRaw()),
        'GET /gate/visitors/entries': ok([insideEntryRaw()], 'OK', { pagination: pageOf([1]) }),
        'POST /gate/parking/guest-sessions': err(409, 'GUEST_ALREADY_PARKED'),
      },
      GUARD,
      [VISITOR],
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Park a guest' }));
    await userEvent.click(
      within(await screen.findByRole('list', { name: 'Visitors inside' })).getByRole('button'),
    );
    const form = screen.getByRole('form', { name: 'Guest check-in' });
    await userEvent.selectOptions(within(form).getByLabelText(/Booked by a flat/), '9200');
    expect(within(form).queryByLabelText('Slot')).toBeNull();
    await userEvent.click(within(form).getByRole('button', { name: 'Check in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('already has a guest slot');
    expect(api.last('POST', '/gate/parking/guest-sessions')?.body).toMatchObject({ allotmentId: 9200 });
    expect(api.last('POST', '/gate/parking/guest-sessions')?.body).not.toHaveProperty('slotId');
  });

  it.each([
    [404, 'ALLOTMENT_NOT_FOUND', undefined, 'This booking is for another flat or another vehicle.'],
    [
      422,
      'GUEST_WINDOW_INVALID',
      [{ field: 'allotmentId', message: 'x' }],
      'from 1 hour before to 1 hour after',
    ],
    [422, 'SLOT_OUT_OF_SERVICE', undefined, 'The booked slot is out of service.'],
    [409, 'GUEST_SLOT_UNAVAILABLE', undefined, 'That guest slot is taken for this time.'],
    [422, 'UNIT_NOT_ELIGIBLE', [{ field: 'hostUnitId', message: 'x' }], 'host is a parking-only unit'],
  ])('explains %s %s from a booking check-in in plain words', async (status, code, errors, text) => {
    show(
      <GateGuestParkingScreen />,
      {
        'GET /gate/parking/guest-slots': ok(boardRaw()),
        'GET /gate/visitors/entries': ok([insideEntryRaw()], 'OK', { pagination: pageOf([1]) }),
        'POST /gate/parking/guest-sessions': err(status, code, errors),
      },
      GUARD,
      [VISITOR],
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Park a guest' }));
    await userEvent.click(
      within(await screen.findByRole('list', { name: 'Visitors inside' })).getByRole('button'),
    );
    const form = screen.getByRole('form', { name: 'Guest check-in' });
    await userEvent.selectOptions(within(form).getByLabelText(/Booked by a flat/), '9200');
    await userEvent.click(within(form).getByRole('button', { name: 'Check in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });

  it('keeps the shared wording when the code points at another field', () => {
    expect(
      gateCheckInError(
        new ApiError(422, 'GUEST_WINDOW_INVALID', 'Hours must be 1 to 12', [
          { field: 'hours', message: 'Hours must be 1 to 12' },
        ]),
      ),
    ).toBe('Hours must be 1 to 12');
    expect(gateCheckInError(new ApiError(409, 'GUEST_ALREADY_PARKED', 'x'))).toBe(
      'This visitor already has a guest slot.',
    );
  });

  it('checks a guest out and shows the overstay fee', async () => {
    const api = show(
      <GateGuestParkingScreen />,
      {
        'GET /gate/parking/guest-slots': ok(boardRaw()),
        'POST /gate/parking/guest-sessions/9188/check-out': ok(
          guestRaw({ status: 'ENDED', oneTimeChargePaise: 10000 }),
        ),
      },
      GUARD,
      [VISITOR],
    );
    const parked = await screen.findByRole('list', { name: 'Parked guests' });
    await userEvent.click(within(parked).getByRole('button', { name: 'Check out G-03' }));
    expect(await screen.findByRole('status')).toHaveTextContent('G-03 is free');
    expect(screen.getByRole('status')).toHaveTextContent('Overstay fee ₹100 billed to flat B-0402.');
    expect(api.last('POST', '/gate/parking/guest-sessions/9188/check-out')?.body).toEqual({});
  });

  it('hides Park a guest without gate.visitors.create', async () => {
    show(
      <GateGuestParkingScreen />,
      { 'GET /gate/parking/guest-slots': ok(boardRaw()) },
      ['gate.visitors.view'],
      [VISITOR],
    );
    await screen.findByRole('list', { name: 'Free guest slots' });
    expect(screen.queryByRole('button', { name: 'Park a guest' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Check out/ })).toBeNull();
  });
});

describe('resident Book guest parking (11.2)', () => {
  const RES = ['resident.visitors.view', 'resident.visitors.create'];
  const PRE = 'parking.guest_parking_pre_booking';
  const base: Routes = {
    'GET /me/parking': ok({ units: [{ unitId: 7, unitLabel: 'A-0101', slots: [] }] }),
    'GET /me/parking/guest-bookings': ok([guestRaw({ status: 'SCHEDULED' })], 'OK', {
      pagination: pageOf([1]),
    }),
  };

  it('books for tomorrow evening (IST instants) and shows the slot chosen by the society', async () => {
    const api = show(
      <BookGuestParkingScreen />,
      {
        ...base,
        'POST /me/parking/guest-bookings': ok(
          guestRaw({ status: 'SCHEDULED', slotCode: 'G-05', guestName: 'Kunal' }),
        ),
      },
      RES,
      [PRE],
    );
    const form = await screen.findByRole('form', { name: 'Book guest parking' });
    const tomorrow = addDaysIST(todayIST(), 1);
    await userEvent.type(within(form).getByLabelText(/Guest name/), 'Kunal');
    await userEvent.type(within(form).getByLabelText(/Vehicle number/), 'gj01cd5678');
    await userEvent.clear(within(form).getByLabelText(/Date/));
    await userEvent.type(within(form).getByLabelText(/Date/), tomorrow);
    await userEvent.type(within(form).getByLabelText(/Arrives at/), '18:00');
    await userEvent.type(within(form).getByLabelText(/Leaves by/), '22:00');
    await userEvent.click(within(form).getByRole('button', { name: 'Book' }));
    await waitFor(() =>
      expect(api.last('POST', '/me/parking/guest-bookings')?.body).toEqual({
        unitId: 7,
        guestName: 'Kunal',
        regNo: 'GJ01CD5678',
        vehicleClass: 'FOUR_WHEELER',
        startsAt: istInstant(tomorrow, '18:00'),
        endsAt: istInstant(tomorrow, '22:00'),
      }),
    );
    expect(await screen.findByText(/Slot G-05 booked for Kunal/)).toBeInTheDocument();
  });

  it('shows the daily limit message from the API', async () => {
    show(
      <BookGuestParkingScreen />,
      {
        ...base,
        'POST /me/parking/guest-bookings': err(
          422,
          'GUEST_BOOKING_LIMIT',
          undefined,
          'At most 2 guest bookings per flat per day',
        ),
      },
      RES,
      [PRE],
    );
    const form = await screen.findByRole('form', { name: 'Book guest parking' });
    const tomorrow = addDaysIST(todayIST(), 1);
    await userEvent.type(within(form).getByLabelText(/Guest name/), 'Kunal');
    await userEvent.clear(within(form).getByLabelText(/Date/));
    await userEvent.type(within(form).getByLabelText(/Date/), tomorrow);
    await userEvent.type(within(form).getByLabelText(/Arrives at/), '18:00');
    await userEvent.type(within(form).getByLabelText(/Leaves by/), '22:00');
    await userEvent.click(within(form).getByRole('button', { name: 'Book' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'At most 2 guest bookings per flat per day',
    );
  });

  it('cancels a booked guest with the version', async () => {
    const api = show(
      <BookGuestParkingScreen />,
      { ...base, 'POST /me/parking/guest-bookings/9188/cancel': ok(guestRaw({ status: 'CANCELLED' })) },
      RES,
      [PRE],
    );
    const list = await screen.findByRole('list', { name: 'My guest bookings' });
    await userEvent.click(within(list).getByRole('button', { name: 'Cancel booking G-03' }));
    await waitFor(() =>
      expect(api.last('POST', '/me/parking/guest-bookings/9188/cancel')?.body).toEqual({ version: 2 }),
    );
    expect(await screen.findByText('Booking cancelled')).toBeInTheDocument();
  });

  it('shows the plan lock without pre-booking', async () => {
    show(<BookGuestParkingScreen />, base, RES, []);
    expect(await screen.findByText(/Not available in your plan|Not in your plan/)).toBeInTheDocument();
  });
});
