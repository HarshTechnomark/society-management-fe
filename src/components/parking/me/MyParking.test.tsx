import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, futureIso, mockApi, navigationMock, ok, resetAll, sampleMe, search } from '@/test/helpers';
import { fakeUploader, signInAs } from '@/test/residentsHelpers';
import {
  PARKING_FEATURES,
  RES_PARKING_PERMS,
  allotment,
  draw,
  meUnit,
  vehicleWrite,
  waitlistItem,
} from '@/test/parkingMeFixtures';
import { visibleDestinations as visibleResidentNav } from '@/components/resident/destinations';
import { ToastProvider } from '@/components/ui/Toast';
import { configureFileUploader } from '@/lib/fileUpload';
import { AddVehicleScreen } from './AddVehicleScreen';
import { MyDrawScreen } from './MyDrawScreen';
import { MyParkingScreen, insuranceBadge, limitText } from './MyParkingScreen';
import { MyWaitlistScreen, leftText } from './MyWaitlistScreen';

vi.mock('next/navigation', () => navigationMock());
beforeEach(() => {
  resetAll();
  configureFileUploader(null);
});

const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const me = (units: unknown[]) => ok({ units });

describe('resident Parking menu and plan', () => {
  const hrefs = (features: string[]) =>
    visibleResidentNav(sampleMe({ permissions: RES_PARKING_PERMS, features })).map(i => i.href);

  it('shows Parking only with parking.vehicle_registry in the plan', () => {
    expect(hrefs([])).not.toContain('/resident/profile/parking');
    expect(hrefs(['parking.vehicle_registry'])).toContain('/resident/profile/parking');
    expect(
      visibleResidentNav(sampleMe({ permissions: [], features: ['parking.vehicle_registry'] })).map(
        i => i.href,
      ),
    ).not.toContain('/resident/parking');
  });

  it('shows the plan card on a direct visit, without calling the API', async () => {
    signInAs(RES_PARKING_PERMS, []);
    const api = mockApi({});
    const a = wrap(<MyParkingScreen />);
    expect(await screen.findByText('Parking is not available in your plan.')).toBeInTheDocument();
    a.unmount();
    // the waitlist needs its own feature
    signInAs(RES_PARKING_PERMS, ['parking.vehicle_registry']);
    wrap(<MyWaitlistScreen />);
    expect(await screen.findByText('Parking waitlist is not available in your plan.')).toBeInTheDocument();
    expect(api.calls).toEqual([]);
  });
});

describe('My parking', () => {
  it('shows slots, vehicles, limits, waitlist and guest bookings per flat', async () => {
    signInAs(RES_PARKING_PERMS, PARKING_FEATURES);
    mockApi({
      'GET /me/parking': me([
        meUnit({
          openViolationsAgainstUnit: 1,
          waitlist: [
            waitlistItem({
              vehicleClass: 'TWO_WHEELER',
              status: 'OFFERED',
              offeredSlot: { id: 9, slotCode: 'S-014' },
              offerExpiresAt: futureIso(3 * 86_400),
            }),
          ],
          guestBookings: [
            {
              id: 77,
              slotCode: 'G-02',
              guestName: 'Anil',
              guestRegNo: 'MH01AA1111',
              status: 'SCHEDULED',
              guestStartsAt: '2026-12-05T12:30:00.000Z',
              guestEndsAt: '2026-12-05T16:30:00.000Z',
            },
          ],
        }),
        meUnit({
          unitId: 102,
          unitLabel: 'B-0402',
          slots: [],
          vehicles: [],
          limits: undefined,
          waitlist: undefined,
        }),
      ]),
    });
    wrap(<MyParkingScreen />);
    expect(await screen.findByText('B1-045')).toBeInTheDocument();
    expect(screen.getByText('Tower A / Basement 1')).toBeInTheDocument();
    expect(screen.getByText('EV charging')).toBeInTheDocument();
    expect(screen.getByText(/₹500 a month/)).toBeInTheDocument();
    expect(screen.getByText('MH 12 AB 1234')).toBeInTheDocument();
    expect(screen.getByText('Insurance expired')).toBeInTheDocument();
    expect(screen.getByText('Sticker PKS/2026-27/000045')).toBeInTheDocument();
    expect(screen.getByText('1 of 2 cars · 0 of 3 two-wheelers')).toBeInTheDocument();
    expect(screen.getByText(/Slot S-014 offered/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See offer' })).toHaveAttribute(
      'href',
      '/resident/parking/waitlist',
    );
    expect(screen.getByText('G-02').closest('li')).toHaveTextContent(/G-02 · Anil · MH01AA1111/);
    expect(screen.getByText('1 parking complaint is open against your flat.')).toBeInTheDocument();
    // second flat: no slot, waitlist not in the payload → no join link
    expect(screen.getByText('Flat B-0402')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add vehicle' })).toHaveAttribute(
      'href',
      '/resident/parking/vehicles/new',
    );
  });

  it('links a recent lottery win to "How was this decided?" only when recentDraws is sent', async () => {
    signInAs(RES_PARKING_PERMS, PARKING_FEATURES);
    mockApi({
      'GET /me/parking': me([
        meUnit({
          recentDraws: [
            {
              entryId: 4105,
              vehicleClass: 'FOUR_WHEELER',
              drawRef: 'PLO/2026-27/000001',
              drawKey: 'PLO-2026-27-000001',
              drawStatus: 'CONFIRMED',
              drawRank: 1,
              allotmentId: 9101,
              closedAt: '2026-11-20T06:30:00.000Z',
            },
          ],
        }),
        // plan without the waitlist: the API omits recentDraws
        meUnit({ unitId: 102, unitLabel: 'B-0402', waitlist: undefined }),
      ]),
    });
    wrap(<MyParkingScreen />);
    const wins = await screen.findByRole('list', { name: 'Lottery wins of A-1203' });
    expect(wins).toHaveTextContent('Won in lottery PLO/2026-27/000001 (Car, rank 1)');
    expect(within(wins).getByRole('link', { name: 'How was this decided?' })).toHaveAttribute(
      'href',
      '/resident/parking/draws/PLO-2026-27-000001',
    );
    expect(screen.queryByRole('list', { name: 'Lottery wins of B-0402' })).toBeNull();
    expect(screen.getAllByRole('link', { name: 'How was this decided?' })).toHaveLength(1);
  });

  it('links guest parking and parking problems by permission and plan (FE-C pages)', async () => {
    signInAs(
      [...RES_PARKING_PERMS, 'resident.visitors.view', 'resident.helpdesk.view'],
      [...PARKING_FEATURES, 'parking.guest_parking_pre_booking'],
    );
    mockApi({ 'GET /me/parking': me([meUnit()]) });
    wrap(<MyParkingScreen />);
    const nav = await screen.findByRole('navigation', { name: 'More parking' });
    expect(within(nav).getByRole('link', { name: 'Book guest parking' })).toHaveAttribute(
      'href',
      '/resident/parking/guests',
    );
    // reporting needs parking.parking_violations in the plan
    expect(within(nav).queryByRole('link', { name: 'Report parking problem' })).toBeNull();
    expect(within(nav).queryByRole('link', { name: 'Against my flat' })).toBeNull();
  });

  it('removes a vehicle with its version', async () => {
    signInAs(RES_PARKING_PERMS, PARKING_FEATURES);
    const api = mockApi({
      'GET /me/parking': [me([meUnit()]), me([meUnit({ vehicles: [] })])],
      'DELETE /me/vehicles/3301': ok(vehicleWrite({ id: 3301, status: 'INACTIVE' })),
    });
    const user = userEvent.setup();
    wrap(<MyParkingScreen />);
    await user.click(await screen.findByRole('button', { name: 'Remove' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove vehicle' }),
    );
    expect(await screen.findByText('No vehicle registered.')).toBeInTheDocument();
    expect(String(api.fn.mock.calls.find(c => String(c[0]).includes('/me/vehicles/3301'))?.[0])).toContain(
      'version=4',
    );
  });

  it('formats badges and limits', () => {
    expect(insuranceBadge('2026-12-10', '2026-12-02')?.[1]).toBe('warn');
    expect(insuranceBadge('2027-06-01', '2026-12-02')?.[1]).toBe('ok');
    expect(insuranceBadge(null)).toBeNull();
    expect(limitText('FOUR_WHEELER', { limit: 1, current: 1 })).toBe('1 of 1 car');
    expect(leftText(3 * 86_400 + 5)).toBe('3 days');
    expect(leftText(3_600)).toBe('1 hour');
    expect(leftText(30)).toBe('1 minute');
  });
});

describe('Add vehicle', () => {
  it('checks the plate, saves and shows "Waiting for verification" with warnings', async () => {
    signInAs(RES_PARKING_PERMS, PARKING_FEATURES);
    fakeUploader();
    const api = mockApi({
      'GET /me/parking': me([meUnit()]),
      'POST /me/vehicles': [
        err(422, 'VEHICLE_LIMIT_EXCEEDED', [
          { field: 'vehicleClass', message: 'Vehicle limit reached', limit: 2, current: 2 },
        ]),
        ok(vehicleWrite({ warnings: ['INSURANCE_EXPIRED'] })),
      ],
    });
    const user = userEvent.setup();
    wrap(<AddVehicleScreen />);
    expect(await screen.findByText('MH 12 AB 1234 or 22 BH 1234 AA')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add vehicle' }));
    expect(screen.getByText('Enter the number plate.')).toBeInTheDocument();
    expect(screen.getByText('Your flat has 1 of 2 cars.')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Number plate/), 'mh14xy9999');
    await user.type(screen.getByLabelText('Make'), 'Maruti');
    await user.upload(
      screen.getByLabelText('Insurance'),
      new File(['x'], 'ins.pdf', { type: 'application/pdf' }),
    );
    await user.type(screen.getByLabelText('Insurance valid till'), '2026-01-31');
    await user.click(screen.getByRole('button', { name: 'Add vehicle' }));
    expect(
      await screen.findByText('Your flat already has 2 of 2 allowed vehicles of this type.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add vehicle' }));
    expect(await screen.findByText('Waiting for verification')).toBeInTheDocument();
    expect(screen.getByText(/The insurance date has passed/)).toBeInTheDocument();
    expect(api.last('POST', '/me/vehicles')?.body).toEqual({
      unitId: 101,
      regNo: 'MH14XY9999',
      vehicleClass: 'FOUR_WHEELER',
      fuelType: 'PETROL',
      make: 'Maruti',
      insuranceFileId: 55,
      insuranceValidTo: '2026-01-31',
    });
  });

  it('asks which flat when the resident has two, preselecting ?unitId', async () => {
    signInAs(RES_PARKING_PERMS, PARKING_FEATURES);
    search.current = new URLSearchParams('unitId=102');
    mockApi({
      'GET /me/parking': me([meUnit(), meUnit({ unitId: 102, unitLabel: 'B-0402' })]),
      'POST /me/vehicles': err(422, 'VEHICLE_NUMBER_INVALID'),
    });
    const user = userEvent.setup();
    wrap(<AddVehicleScreen />);
    expect(await screen.findByLabelText(/Flat/)).toHaveValue('102');
    await user.type(screen.getByLabelText(/Number plate/), 'MH12AB12345');
    await user.click(screen.getByRole('button', { name: 'Add vehicle' }));
    expect(await screen.findAllByText(/Enter a valid number plate/)).not.toHaveLength(0);
  });
});

describe('Waitlist (resident)', () => {
  const offered = () =>
    waitlistItem({
      status: 'OFFERED',
      queuePosition: 1,
      offeredSlot: { id: 501, slotCode: 'B2-010' },
      offerExpiresAt: futureIso(2 * 86_400 + 60),
      drawRef: 'PLO/2026-27/000001',
      drawRank: 1,
      drawStatus: 'CONFIRMED',
      version: 3,
    });

  it('shows the offer with the deadline, accepts it and links "How was this decided?"', async () => {
    signInAs(RES_PARKING_PERMS, PARKING_FEATURES);
    const api = mockApi({
      'GET /me/parking': [me([meUnit({ waitlist: [offered()] })]), me([meUnit({ waitlist: [] })])],
      'POST /me/parking/waitlist/4101/accept': ok({
        ...offered(),
        status: 'ALLOTTED',
        allotment: allotment(),
      }),
    });
    const user = userEvent.setup();
    wrap(<MyWaitlistScreen />);
    expect(await screen.findByText('Slot B2-010 is offered to you')).toBeInTheDocument();
    expect(screen.getByText(/\(2 days left\)/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'How was this decided?' })).toHaveAttribute(
      'href',
      '/resident/parking/draws/PLO-2026-27-000001',
    );
    await user.click(screen.getByRole('button', { name: 'Accept slot' }));
    expect(await screen.findByText('Slot B2-010 is yours')).toBeInTheDocument();
    expect(api.last('POST', '/me/parking/waitlist/4101/accept')?.body).toEqual({ version: 3 });
  });

  it('hides the rank of a rejected draw but keeps the link to it', async () => {
    signInAs(RES_PARKING_PERMS, PARKING_FEATURES);
    mockApi({
      'GET /me/parking': me([
        meUnit({
          waitlist: [waitlistItem({ drawRef: 'PLO/2026-27/000002', drawRank: 2, drawStatus: 'REJECTED' })],
        }),
      ]),
    });
    wrap(<MyWaitlistScreen />);
    const line = (await screen.findByText(/Lottery PLO\/2026-27\/000002/)).closest('p')!;
    expect(line).not.toHaveTextContent('rank 2');
    expect(within(line).getByRole('link', { name: 'How was this decided?' })).toHaveAttribute(
      'href',
      '/resident/parking/draws/PLO-2026-27-000002',
    );
  });

  it('declines after a confirmation', async () => {
    signInAs(RES_PARKING_PERMS, PARKING_FEATURES);
    const api = mockApi({
      'GET /me/parking': me([meUnit({ waitlist: [offered()] })]),
      'POST /me/parking/waitlist/4101/decline': ok({ ...offered(), status: 'DECLINED' }),
    });
    const user = userEvent.setup();
    wrap(<MyWaitlistScreen />);
    await user.click(await screen.findByRole('button', { name: 'Decline' }));
    const dialog = await screen.findByRole('dialog', { name: 'Decline slot B2-010?' });
    await user.click(within(dialog).getByRole('button', { name: 'Decline' }));
    expect(await screen.findByText('Offer declined')).toBeInTheDocument();
    expect(api.last('POST', '/me/parking/waitlist/4101/decline')?.body).toEqual({ version: 3 });
  });

  it('joins with preferences; explains the eligibility reason', async () => {
    signInAs(RES_PARKING_PERMS, PARKING_FEATURES);
    const api = mockApi({
      'GET /me/parking': [
        me([meUnit({ waitlist: [] })]),
        me([meUnit({ waitlist: [waitlistItem({ queuePosition: 4 })] })]),
      ],
      'POST /me/parking/waitlist': [
        err(422, 'WAITLIST_NOT_ELIGIBLE', [{ field: 'unitId', message: 'x', reason: 'ALREADY_HAS_SLOT' }]),
        ok(waitlistItem({ queuePosition: 4 })),
      ],
    });
    const user = userEvent.setup();
    wrap(<MyWaitlistScreen />);
    expect(await screen.findByText('Your flat is not on the waitlist.')).toBeInTheDocument();
    await user.click(screen.getByLabelText('I need an EV charging slot'));
    await user.click(screen.getByRole('button', { name: 'Join waitlist' }));
    expect(await screen.findByText('This flat already holds a slot of this type.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Join waitlist' }));
    expect(await screen.findByText('You are number 4 in the queue')).toBeInTheDocument();
    expect(api.last('POST', '/me/parking/waitlist')?.body).toEqual({
      unitId: 101,
      vehicleClass: 'FOUR_WHEELER',
      wantsEv: true,
      preferCovered: false,
    });
    // already queued for cars: only two-wheelers remain to join
    await waitFor(() => expect(screen.getByLabelText('Vehicle type')).toHaveValue('TWO_WHEELER'));
  });

  it('is read-only after a downgrade: no join, accept or leave', async () => {
    signInAs(RES_PARKING_PERMS, ['parking.vehicle_registry']);
    const { entitlementsStore } = await import('@/lib/entitlements');
    entitlementsStore.set({
      planCode: 'STARTER',
      status: 'ACTIVE',
      generation: 1,
      features: ['parking.vehicle_registry'],
      readOnlyFeatures: ['parking.waitlist_fair_lottery'],
      flags: {},
    });
    mockApi({ 'GET /me/parking': me([meUnit({ waitlist: [offered()] })]) });
    wrap(<MyWaitlistScreen />);
    expect(await screen.findByText('Slot B2-010 is offered to you')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept slot' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Join waitlist' })).not.toBeInTheDocument();
  });
});

describe('Lottery result (resident)', () => {
  it('shows seed, hashes and ranks with other flats masked and mine marked', async () => {
    signInAs(RES_PARKING_PERMS, PARKING_FEATURES);
    mockApi({
      'GET /me/parking/draws/PLO-2026-27-000001': ok(
        draw({
          drawStatus: 'CONFIRMED',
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
    wrap(<MyDrawScreen drawKey="PLO-2026-27-000001" />);
    expect(await screen.findByText('How was this decided?')).toBeInTheDocument();
    expect(screen.getByText('Sensex close 14-Nov-2026 77,412.35')).toBeInTheDocument();
    expect(screen.getByText('5'.repeat(64))).toBeInTheDocument();
    expect(screen.getByText('a'.repeat(64))).toBeInTheDocument();
    const rows = screen.getAllByRole('row');
    expect(within(rows[1]).getByText('X-XXXX')).toBeInTheDocument();
    expect(within(rows[1]).queryByText('(your flat)')).not.toBeInTheDocument();
    expect(within(rows[2]).getByText('(your flat)')).toBeInTheDocument();
    expect(within(rows[2]).getByText('In line')).toBeInTheDocument();
  });

  it('a flat that did not take part gets the not-found message', async () => {
    signInAs(RES_PARKING_PERMS, PARKING_FEATURES);
    mockApi({
      'GET /me/parking/draws/PLO-2026-27-000009': err(404, 'DRAW_NOT_FOUND', undefined, 'Draw not found'),
    });
    wrap(<MyDrawScreen drawKey="PLO-2026-27-000009" />);
    expect(await screen.findByText('Draw not found')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the waitlist' })).toBeInTheDocument();
  });
});
