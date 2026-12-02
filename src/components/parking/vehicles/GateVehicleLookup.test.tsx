import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { GUARD, VEHICLE_FEATURES, cacheItemRaw, lookupRaw } from '@/test/parkingVehiclesFixtures';
import { signInAs } from '@/test/residentsHelpers';
import { mapCacheFeed } from '@/services/parking.vehicles';
import { GateVehicleLookup, VehicleCache } from './GateVehicleLookup';

vi.mock('next/navigation', () => navigationMock());
beforeEach(() => resetAll());

type Routes = Parameters<typeof mockApi>[0];
const fullCache = ok({
  full: true,
  serverTime: '2026-11-16T12:30:00.000Z',
  items: [cacheItemRaw(), cacheItemRaw({ regNo: 'MH12CD5678', unitLabel: 'B-201', status: 'BLOCKED' })],
});
function show(routes: Routes, perms = GUARD) {
  signInAs(perms, VEHICLE_FEATURES);
  const api = mockApi({ 'GET /gate/vehicles/cache': fullCache, ...routes });
  render(<GateVehicleLookup />);
  return api;
}
const keypad = () => screen.getByRole('group', { name: 'Plate keypad' });
const tap = async (text: string) => {
  for (const ch of text) await userEvent.click(within(keypad()).getByRole('button', { name: ch }));
};

describe('Guard vehicle lookup (11.3)', () => {
  it('types a plate on the keypad and shows a BLOCKED vehicle in red, without a phone', async () => {
    const api = show({
      'GET /gate/vehicles/lookup': ok(lookupRaw({ status: 'BLOCKED', mobile: '9876543210' })),
    });
    await tap('MH12AB1234');
    expect(screen.getByLabelText('Vehicle number')).toHaveValue('MH12AB1234');
    await userEvent.click(screen.getByRole('button', { name: 'Look up' }));
    const card = await screen.findByRole('status');
    expect(card).toHaveAttribute('data-blocked', 'true');
    expect(card).toHaveTextContent('Blocked: do not allow entry.');
    expect(card).toHaveTextContent('A-1203');
    expect(card).toHaveTextContent('B1-045');
    expect(card).toHaveTextContent('Riya');
    expect(card).toHaveTextContent('PKS/2026-27/000045');
    expect(card).not.toHaveTextContent('9876543210');
    expect(within(card).getByRole('button', { name: 'Call flat' })).toBeDisabled();
    expect(new URL(String(api.fn.mock.calls.at(-1)?.[0])).searchParams.get('regNo')).toBe('MH12AB1234');
  });

  it('shows a guest and an unknown vehicle', async () => {
    show({
      'GET /gate/vehicles/lookup': [
        ok({
          kind: 'GUEST',
          regNo: 'KA01AB0001',
          guestName: 'Amit',
          hostUnitLabel: 'B-201',
          slotCode: 'G-01',
          guestEndsAt: '2026-11-16T14:30:00.000Z',
          status: 'ACTIVE',
        }),
        ok({ kind: 'NONE', regNo: 'KA01AB0002' }),
      ],
    });
    await userEvent.type(screen.getByLabelText('Vehicle number'), 'ka01ab0001');
    await userEvent.click(screen.getByRole('button', { name: 'Look up' }));
    const guest = await screen.findByRole('status');
    expect(guest).toHaveTextContent('Amit');
    expect(guest).toHaveTextContent('B-201');
    expect(guest).toHaveTextContent('G-01');
    await userEvent.click(screen.getByRole('button', { name: 'Look up' }));
    expect(await screen.findByText('Not registered in this society.')).toBeInTheDocument();
  });

  it('searches part of the number only from 4 characters', async () => {
    const api = show({
      'GET /gate/vehicles/search': ok([lookupRaw(), lookupRaw({ regNo: 'MH12AB1299', vehicleId: 3302 })]),
    });
    await tap('AB1');
    const searchBtn = screen.getByRole('button', { name: 'Search part of the number' });
    expect(searchBtn).toBeDisabled();
    await tap('2');
    expect(searchBtn).toBeEnabled();
    await userEvent.click(searchBtn);
    const list = await screen.findByRole('list', { name: 'Matching vehicles' });
    expect(within(list).getAllByRole('status')).toHaveLength(2);
    expect(new URL(String(api.fn.mock.calls.at(-1)?.[0])).searchParams.get('q')).toBe('AB12');
  });

  it('serves the device list with an offline badge when the server cannot be reached', async () => {
    const api = show({});
    await waitFor(() => expect(screen.getByText(/2 vehicles are kept for offline use/)).toBeInTheDocument());
    // no route for the lookup: the fetch stub throws, which the client reports as NETWORK_ERROR
    const base = api.fn.getMockImplementation()!;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (String(url).includes('/gate/vehicles/cache')) return base(url, init);
        throw new TypeError('Failed to fetch');
      }),
    );
    await userEvent.type(screen.getByLabelText('Vehicle number'), 'mh 12 cd 5678');
    await userEvent.click(screen.getByRole('button', { name: 'Look up' }));
    expect(await screen.findByText('Offline: from the device list')).toBeInTheDocument();
    const card = screen.getByRole('status');
    expect(card).toHaveTextContent('B-201');
    expect(card).toHaveAttribute('data-blocked', 'true');
    expect(card).not.toHaveTextContent('Sticker');
  });

  it('shows the error without a cache, and asks for access without the permission', async () => {
    show({
      'GET /gate/vehicles/cache': err(401, 'DEVICE_NOT_PAIRED'),
      'GET /gate/vehicles/lookup': err(401, 'DEVICE_NOT_PAIRED'),
    });
    await userEvent.type(screen.getByLabelText('Vehicle number'), 'MH12AB1234');
    await userEvent.click(screen.getByRole('button', { name: 'Look up' }));
    expect(await screen.findByText(/not a paired gate device/)).toBeInTheDocument();
  });

  it('asks for access without gate.vehicles.view', async () => {
    show({}, ['gate.visitors.view']);
    expect(await screen.findByText('You do not have access')).toBeInTheDocument();
  });
});

describe('VehicleCache', () => {
  it('applies a full snapshot, then a delta with deletions, and searches exact first', () => {
    const c = new VehicleCache();
    c.apply(
      mapCacheFeed({
        full: true,
        serverTime: 't1',
        items: [
          cacheItemRaw({ regNo: 'MH12AB12345' }),
          cacheItemRaw(),
          cacheItemRaw({ regNo: 'DL01CAB0123' }),
        ],
      }),
    );
    expect(c.size).toBe(3);
    expect(c.search('ab1234').map(r => r.regNo)).toEqual(['MH12AB1234', 'MH12AB12345']);
    c.apply(mapCacheFeed({ full: false, serverTime: 't2', items: [cacheItemRaw({ deleted: true })] }));
    expect(c.size).toBe(2);
    expect(c.since).toBe('t2');
    expect(c.lookup('MH 12 AB 1234')).toEqual({ kind: 'NONE', regNo: 'MH12AB1234' });
  });
});
