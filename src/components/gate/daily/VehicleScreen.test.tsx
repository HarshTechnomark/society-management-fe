import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setMe } from '@/lib/auth';
import type { VehicleCacheItem } from '@/lib/gate/engine/net';
import type { FakeEngine } from '@/lib/gate/fakeEngine';
import { navigationMock, sampleMe } from '@/test/helpers';
import { renderGate, testConfig, testEngine } from '../home/testing';
import { VehicleScreen } from './VehicleScreen';

vi.mock('next/navigation', () => navigationMock());
afterEach(() => setMe(null));

const v = (regNo: string, over: Partial<VehicleCacheItem> = {}): VehicleCacheItem => ({
  regNo,
  vehicleClass: 'CAR',
  make: 'Maruti',
  colour: 'White',
  unitLabel: 'A-101',
  slots: ['P-12'],
  ownerFirstName: 'Amit',
  status: 'ACTIVE',
  ...over,
});

function withVehicles(engine: FakeEngine, items: VehicleCacheItem[], refresh?: () => Promise<void>) {
  Object.assign(engine.getCache(), { vehicles: async () => items });
  if (refresh) Object.assign(engine, { refreshVehicles: refresh });
}

describe('Vehicle Lookup (F10, BR-27-16)', () => {
  it('finds the flat and slot from the cache, offline too; nothing is sent', async () => {
    const engine = testEngine({
      online: false,
      state: { cache: { state: 'FRESH', lastBootstrapAt: Date.now(), vehiclesAt: Date.now() - 60_000 } },
    });
    withVehicles(engine, [v('MH12AB1234'), v('MH14CD1234', { unitLabel: 'B-202', slots: [] })]);
    const api = vi.fn();
    vi.stubGlobal('fetch', api);
    renderGate(<VehicleScreen />, {}, engine);
    expect(await screen.findByText(/2 vehicles saved on this tablet/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Vehicle number'), { target: { value: 'mh 12 ab-1234' } });
    const rows = await screen.findAllByTestId('gate-vehicle-row');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('MH12AB1234');
    expect(rows[0]).toHaveTextContent('A-101');
    expect(rows[0]).toHaveTextContent('P-12');
    fireEvent.change(screen.getByLabelText('Vehicle number'), { target: { value: '1234' } });
    await waitFor(() => expect(screen.getAllByTestId('gate-vehicle-row')).toHaveLength(2));
    expect(screen.getAllByTestId('gate-vehicle-slots')[1]).toHaveTextContent('No slot');
    expect(screen.queryByTestId('gate-vehicle-outdated')).not.toBeInTheDocument();
    expect(api.mock.calls.filter(c => String(c[0]).includes('/gate/vehicles'))).toEqual([]);
  });

  it('"Data may be outdated" after 24 hours; an unknown number can be reported', async () => {
    const engine = testEngine({
      state: {
        cache: { state: 'FRESH', lastBootstrapAt: Date.now(), vehiclesAt: Date.now() - 25 * 3_600_000 },
      },
    });
    withVehicles(engine, [v('MH12AB1234')]);
    renderGate(<VehicleScreen />, {}, engine);
    expect(await screen.findByTestId('gate-vehicle-outdated')).toHaveTextContent('Data may be outdated.');
    fireEvent.change(screen.getByLabelText('Vehicle number'), { target: { value: 'KA01ZZ9999' } });
    expect(await screen.findByTestId('gate-vehicle-unknown')).toHaveTextContent(
      'KA01ZZ9999 is not a society vehicle.',
    );
    expect(screen.getByRole('link', { name: /Report this vehicle/ })).toHaveAttribute(
      'href',
      '/gate/parking/violations?regNo=KA01ZZ9999',
    );
  });

  it('an empty cache online asks the engine for the vehicles', async () => {
    const engine = testEngine();
    const items: VehicleCacheItem[] = [];
    const refresh = vi.fn(async () => void items.push(v('DL3CAB0001')));
    withVehicles(engine, items, refresh);
    renderGate(<VehicleScreen />, {}, engine);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText('Vehicle number'), { target: { value: 'DL3C' } });
    expect(await screen.findByTestId('gate-vehicle-row')).toHaveTextContent('DL3CAB0001');
  });

  it('locked when the cache is not FRESH; hidden without the plan or permission', async () => {
    const locked = renderGate(<VehicleScreen />, {
      state: { cache: { state: 'EXPIRED', lastBootstrapAt: 1, vehiclesAt: 1 } },
    });
    expect(await screen.findByTestId('gate-daily-locked')).toBeInTheDocument();
    expect(screen.queryByLabelText('Vehicle number')).not.toBeInTheDocument();
    locked.unmount();
    const off = renderGate(<VehicleScreen />, { cache: { config: testConfig({ vehicleLookup: false }) } });
    expect(await screen.findByTestId('gate-daily-hidden')).toBeInTheDocument();
    off.unmount();
    setMe(sampleMe({ permissions: ['gate.visitors.view'] }));
    renderGate(<VehicleScreen />);
    expect(await screen.findByTestId('gate-daily-hidden')).toBeInTheDocument();
  });
});
