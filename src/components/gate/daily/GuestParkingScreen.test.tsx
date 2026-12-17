import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok } from '@/test/helpers';
import type { GuestParking } from '@/types/gate';
import { renderGate, testEngine, testEntry } from '../home/testing';
import { GuestParkingPicker, guestParkingOf } from './GuestParkingPicker';
import { GuestParkingScreen } from './GuestParkingScreen';
import { loadList } from './listCache';
import type { GuestSlots } from './types';

vi.mock('next/navigation', () => navigationMock());

const slots: GuestSlots = {
  free: [
    { id: 301, slotCode: 'G-1', vehicleClass: 'CAR', location: null },
    { id: 302, slotCode: 'G-2', vehicleClass: 'CAR', location: null },
  ],
  active: [
    {
      id: 401,
      slotCode: 'G-5',
      guestName: 'Rohit',
      guestRegNo: 'MH12AB1234',
      hostUnitLabel: 'A-101',
      guestEndsAt: '2026-12-16T12:00:00Z',
      overstay: true,
    },
  ],
  bookingsToday: [],
};

describe('Guest parking (F18)', () => {
  it('check-out is a lane B item for the session (no version); the guest leaves the list', async () => {
    mockApi({ 'GET /gate/parking/guest-slots': ok(slots) });
    const respond = vi.fn(async () => ({ id: 401, status: 'ENDED' }));
    const { engine } = renderGate(<GuestParkingScreen />, { respond });
    const row = await screen.findByTestId('gate-parking-row');
    expect(row).toHaveTextContent('G-5 · MH12AB1234');
    expect(row).toHaveTextContent('Time over');
    expect(screen.getByTestId('gate-parking-free')).toHaveTextContent('2 free guest slots.');
    fireEvent.click(within(row).getByRole('button', { name: 'Check out vehicle MH12AB1234' }));
    expect(await screen.findByTestId('gate-daily-notice')).toHaveTextContent('Vehicle checked out.');
    expect(engine.fake.items[0]).toMatchObject({
      type: 'GUEST_PARKING_CHECK_OUT',
      lane: 'B',
      targetId: 401,
      payload: {},
    });
    expect((respond.mock.calls[0] as unknown[])[2]).toMatchObject({ targetId: 401 });
  });

  it('parking a guest who is inside is online only; a suspended society gets a plain sentence', async () => {
    const api = mockApi({
      'GET /gate/parking/guest-slots': ok(slots),
      'GET /gate/visitors/entries': ok([
        testEntry({ id: 901, status: 'INSIDE', vehicleNumber: 'KA01AB0001' }),
      ]),
      'POST /gate/parking/guest-sessions': [err(423, 'SOCIETY_SUSPENDED'), ok({ id: 402 })],
    });
    const { engine } = renderGate(<GuestParkingScreen />);
    fireEvent.click(await screen.findByRole('button', { name: /Park a guest who is inside/ }));
    const form = screen.getByTestId('gate-parking-park');
    fireEvent.click(await within(form).findByRole('button', { name: /Rakesh Kumar/ }));
    expect(within(form).getByLabelText('Vehicle number')).toHaveValue('KA01AB0001');
    fireEvent.click(within(form).getByRole('button', { name: /G-2/ }));
    fireEvent.click(within(form).getByRole('button', { name: /^🅿 Park$/ }));
    expect(await within(form).findByTestId('gate-daily-error')).toHaveTextContent('on hold');
    expect(engine.fake.items).toHaveLength(0);
    fireEvent.click(within(form).getByRole('button', { name: /^🅿 Park$/ }));
    expect(await screen.findByTestId('gate-daily-notice')).toHaveTextContent('Guest vehicle parked.');
    expect(api.last('POST', '/gate/parking/guest-sessions')?.body).toEqual({
      visitorEntryId: 901,
      hostUnitId: 12,
      regNo: 'KA01AB0001',
      guestName: 'Rakesh Kumar',
      slotId: 302,
      hours: 2,
    });
  });

  it('offline: the park button is disabled; check-out from the stored list is queued', async () => {
    mockApi({ 'GET /gate/parking/guest-slots': ok(slots) });
    const engine = testEngine();
    const first = renderGate(<GuestParkingScreen />, {}, engine);
    await screen.findByTestId('gate-parking-row');
    await waitFor(async () => expect(await loadList(engine, 'guestSlots')).not.toBeNull());
    first.unmount();
    engine.fake.setOnline(false);
    renderGate(<GuestParkingScreen />, {}, engine);
    expect(screen.getByRole('button', { name: /Park a guest/ })).toBeDisabled();
    const row = await screen.findByTestId('gate-parking-row');
    fireEvent.click(within(row).getByRole('button', { name: 'Check out vehicle MH12AB1234' }));
    expect(await screen.findByTestId('gate-daily-notice')).toHaveTextContent('Saved on this tablet');
    expect(engine.fake.items[0]).toMatchObject({
      type: 'GUEST_PARKING_CHECK_OUT',
      status: 'PENDING',
      targetId: 401,
    });
  });

  it('picker: hours always, free slots only online; payload part without empty keys', async () => {
    mockApi({ 'GET /gate/parking/guest-slots': ok(slots) });
    function Host() {
      const [v, setV] = useState<GuestParking | null>(null);
      return (
        <>
          <GuestParkingPicker value={v} onChange={setV} />
          <output data-testid="value">{JSON.stringify(guestParkingOf(v))}</output>
        </>
      );
    }
    const { engine } = renderGate(<Host />);
    fireEvent.click(screen.getByRole('button', { name: '4 hours' }));
    fireEvent.click(await screen.findByRole('button', { name: /G-1/ }));
    expect(screen.getByTestId('value')).toHaveTextContent('{"guestParking":{"slotId":301,"hours":4}}');
    fireEvent.click(screen.getByRole('button', { name: /G-1/ }));
    expect(screen.getByTestId('value')).toHaveTextContent('{"guestParking":{"hours":4}}');
    engine.fake.setOnline(false);
    await waitFor(() =>
      expect(screen.getByText(/A free slot will be given when online/)).toBeInTheDocument(),
    );
    expect(screen.queryByRole('button', { name: /G-1/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'No parking' }));
    expect(screen.getByTestId('value')).toHaveTextContent('{}');
    expect(guestParkingOf({})).toEqual({});
  });
});
