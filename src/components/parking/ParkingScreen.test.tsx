import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll, sampleMe, search } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  LOCATIONS,
  PK_ALL,
  PK_STANDARD,
  PK_VIEW,
  pageOf,
  settingsRaw,
  slotRaw,
  summaryRaw,
} from '@/test/parkingSlotsFixtures';
import { pageOf as vehiclePageOf, vehicleRaw } from '@/test/parkingVehiclesFixtures';
import { pageOf as violationPageOf, violationRaw } from '@/test/parkingViolationsFixtures';
import { ToastProvider } from '@/components/ui/Toast';
import { ADMIN_NAV, visibleAdminNav } from '@/components/setup/AdminNav';
import { entitlementsStore } from '@/lib/entitlements';
import { ParkingScreen } from './ParkingScreen';

vi.mock('next/navigation', () => navigationMock());
beforeEach(() => resetAll());

const wrap = () =>
  render(
    <ToastProvider>
      <ParkingScreen />
    </ToastProvider>,
  );
const slotsApi = (extra: Parameters<typeof mockApi>[0] = {}) =>
  mockApi({
    'GET /parking/slots': { ...ok([slotRaw()]), extra: pageOf(1) },
    'GET /parking/summary': ok(summaryRaw()),
    'GET /locations': LOCATIONS,
    ...extra,
  });

describe('Parking shell (11.1)', () => {
  it('shows the eight tabs in spec order for a member with every parking view', async () => {
    signInAs([...PK_ALL, 'parking.vehicles.view', 'parking.violations.view'], PK_STANDARD);
    slotsApi();
    wrap();
    const tabs = await screen.findAllByRole('tab');
    expect(tabs.map(t => t.textContent)).toEqual([
      'Slots',
      'Allotments',
      'Vehicles',
      'Stickers',
      'Violations',
      'Waitlist',
      'Guest parking',
      'Settings',
    ]);
    expect(await screen.findByText('B1-045')).toBeInTheDocument();
  });

  it('renders the Vehicles, Stickers and Waitlist tabs of parts B and D', async () => {
    signInAs([...PK_VIEW, 'parking.vehicles.view'], PK_STANDARD);
    slotsApi({
      'GET /vehicles': ok([vehicleRaw()], 'OK', vehiclePageOf(1)),
      'GET /parking/stickers': ok([], 'OK', vehiclePageOf(0)),
      'GET /parking/waitlist': ok([], 'OK', vehiclePageOf(0)),
    });
    wrap();
    await userEvent.click(await screen.findByRole('tab', { name: 'Vehicles' }));
    const table = await screen.findByRole('table', { name: 'Vehicles' });
    expect(within(table).getByText('MH 12 AB 1234')).toBeInTheDocument();
    expect(screen.queryByText(/is coming with the next parking update/)).toBeNull();
    await userEvent.click(screen.getByRole('tab', { name: 'Stickers' }));
    expect(screen.queryByText(/is coming with the next parking update/)).toBeNull();
    await userEvent.click(screen.getByRole('tab', { name: 'Waitlist' }));
    expect(screen.queryByText(/is coming with the next parking update/)).toBeNull();
  });

  it('renders the Violations and Guest parking tabs of part C', async () => {
    signInAs([...PK_VIEW, 'parking.violations.view'], PK_STANDARD);
    slotsApi({
      'GET /parking/violations': ok([violationRaw()], 'OK', { pagination: violationPageOf([1]) }),
      'GET /parking/guest-sessions': ok([], 'OK', { pagination: violationPageOf([]) }),
    });
    wrap();
    await userEvent.click(await screen.findByRole('tab', { name: 'Violations' }));
    const cards = await screen.findByRole('list', { name: 'Violations' });
    expect(cards).toHaveTextContent('Wrong slot · MH 14 XY 9999');
    await userEvent.click(screen.getByRole('tab', { name: 'Guest parking' }));
    expect(screen.getByRole('tab', { name: 'Guest parking' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByText(/is coming with the next parking update/)).toBeNull();
  });

  it('hides tabs the permissions do not allow and opens ?tab= directly', async () => {
    search.current = new URLSearchParams('tab=settings');
    signInAs(PK_VIEW, PK_STANDARD);
    mockApi({ 'GET /society/settings': ok(settingsRaw()) });
    wrap();
    expect(await screen.findByRole('form', { name: 'Parking settings' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Vehicles' })).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Violations' })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Settings' })).toHaveAttribute('aria-selected', 'true');
  });

  it('shows "Not in your plan" on a plan without parking (Starter)', async () => {
    signInAs(PK_ALL, []);
    wrap();
    expect(await screen.findByText(/Not (available )?in your plan/)).toBeInTheDocument();
    expect(screen.queryByRole('tab')).toBeNull();
  });

  it('keeps the tabs open read-only after a downgrade', async () => {
    signInAs(PK_ALL, []);
    entitlementsStore.set({
      planCode: 'STARTER',
      status: 'ACTIVE',
      generation: 2,
      features: [],
      readOnlyFeatures: ['parking.parking_structure', 'parking.slot_allotment'],
      flags: {},
    } as never);
    slotsApi();
    wrap();
    expect(await screen.findByText('B1-045')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add slot' })).toBeNull();
  });

  it('shows the plan card inside a tab whose feature the plan lacks', async () => {
    signInAs(PK_VIEW, ['parking.parking_structure']);
    slotsApi();
    wrap();
    await userEvent.click(await screen.findByRole('tab', { name: 'Allotments' }));
    expect(
      within(screen.getByRole('tabpanel')).getByText('Allotments is not available in your plan.'),
    ).toBeInTheDocument();
  });
});

describe('admin nav', () => {
  it('lists Parking after Gate and security, before Amenities', () => {
    const titles = ADMIN_NAV.map(g => g.title);
    expect(titles.indexOf('Parking')).toBe(titles.indexOf('Gate and security') + 1);
    expect(titles.indexOf('Parking')).toBeLessThan(titles.indexOf('Amenities'));
  });
  it('shows the entry with parking.slots.view on a plan with parking only', () => {
    const me = sampleMe({ permissions: PK_VIEW, features: PK_STANDARD });
    signInAs(me.permissions, PK_STANDARD);
    const hrefs = (m = me) => visibleAdminNav(m).flatMap(g => g.items.map(i => i.href));
    expect(hrefs()).toContain('/admin/parking');
    signInAs(me.permissions, []);
    expect(hrefs(sampleMe({ permissions: PK_VIEW }))).not.toContain('/admin/parking');
    signInAs([], PK_STANDARD);
    expect(hrefs(sampleMe({ permissions: [], features: PK_STANDARD }))).not.toContain('/admin/parking');
  });
});

describe('Settings tab (7.7)', () => {
  const open = async () => {
    search.current = new URLSearchParams('tab=settings');
    wrap();
    return screen.findByRole('form', { name: 'Parking settings' });
  };

  it('groups the keys and saves only the changed ones with their versions', async () => {
    signInAs(PK_ALL, PK_STANDARD);
    const api = mockApi({
      'GET /society/settings': ok(settingsRaw()),
      'PATCH /society/settings': ok([
        { ...settingsRaw()[0]!, value: 3, version: 2 },
        { ...settingsRaw()[20]!, value: 75000, version: 2 },
      ]),
    });
    const form = await open();
    for (const g of ['Vehicles', 'Charges', 'Guest parking', 'Stickers', 'Violations', 'Waitlist'])
      expect(within(form).getByRole('group', { name: g })).toBeInTheDocument();
    const cars = within(form).getByLabelText('Most cars per flat');
    await userEvent.clear(cars);
    await userEvent.type(cars, '3');
    const fine = within(form).getByLabelText('Default fine (₹)');
    expect(fine).toHaveValue('500');
    await userEvent.clear(fine);
    await userEvent.type(fine, '750');
    await userEvent.click(within(form).getByRole('switch', { name: 'Only flats without a slot can join' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(api.last('PATCH', '/society/settings')).toBeTruthy());
    expect(api.last('PATCH', '/society/settings')!.body).toEqual({
      changes: [
        { key: 'parking.maxFourWheelersPerUnit', value: 3, version: 1 },
        { key: 'parking.defaultFinePaise', value: 75000, version: 1 },
        { key: 'parking.waitlistOnlyWithoutSlot', value: true, version: 1 },
      ],
    });
    expect(await screen.findByText('Parking settings saved.')).toBeInTheDocument();
  });

  it('shows a field error inline before saving and the stale message after', async () => {
    signInAs(PK_ALL, PK_STANDARD);
    const api = mockApi({
      'GET /society/settings': ok(settingsRaw()),
      'PATCH /society/settings': err(409, 'STALE_VERSION'),
    });
    const form = await open();
    const hours = within(form).getByLabelText('Longest guest stay (hours)');
    await userEvent.clear(hours);
    await userEvent.type(hours, '100');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await within(form).findByText('From 1 to 72.')).toBeInTheDocument();
    expect(api.last('PATCH', '/society/settings')).toBeUndefined();
    await userEvent.clear(hours);
    await userEvent.type(hours, '6');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText(/Someone else changed this/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload settings' })).toBeInTheDocument();
  });

  it('is read-only without parking.slots.edit', async () => {
    signInAs(PK_VIEW, PK_STANDARD);
    mockApi({ 'GET /society/settings': ok(settingsRaw()) });
    const form = await open();
    expect(within(form).getByLabelText('Most cars per flat')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
  });
});
