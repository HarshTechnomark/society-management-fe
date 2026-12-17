import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok } from '@/test/helpers';
import type { ScannerProps } from '../pass/QrScanner';
import { renderGate, testEngine } from '../home/testing';
import { AmenityScreen } from './AmenityScreen';
import { loadList } from './listCache';
import type { AmenityBooking } from './types';

vi.mock('next/navigation', () => navigationMock());

const units = [{ id: 12, label: 'A-101', buildingId: 1, floor: 1, approverCount: 1 }];
const booking = (over: Partial<AmenityBooking> = {}): AmenityBooking => ({
  id: 91,
  bookingNo: 'BKG/2026-27/000123',
  amenityName: 'Clubhouse',
  unitLabel: 'A-101',
  bookerFirstName: 'Priya',
  slotLabel: '6 pm to 8 pm',
  startAt: '2026-12-16T12:30:00Z',
  endAt: '2026-12-16T14:30:00Z',
  headcount: 12,
  status: 'CONFIRMED',
  ...over,
});
const done = {
  id: 91,
  bookingNo: 'BKG/2026-27/000123',
  amenityName: 'Clubhouse',
  unitLabel: 'A-101',
  slotLabel: '6 pm to 8 pm',
  status: 'CHECKED_IN',
  checkedInAt: 'x',
  headcount: 12,
};
const TOKEN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const keyOf = (call: unknown[] | undefined) => {
  const h = (call?.[1] as RequestInit | undefined)?.headers;
  return h instanceof Headers
    ? h.get('Idempotency-Key')
    : (h as Record<string, string> | undefined)?.['Idempotency-Key'];
};

describe('Amenity check-in (F17)', () => {
  it('QR scan checks in online with an Idempotency-Key and refreshes the list', async () => {
    const api = mockApi({
      'GET /gate/amenity-bookings/today': [ok([booking()]), ok([booking({ status: 'CHECKED_IN' })])],
      'POST /gate/amenity-bookings/check-in': ok(done),
    });
    function FakeScanner({ onResult }: ScannerProps) {
      useEffect(() => onResult(`https://app.example/b/${TOKEN}`), [onResult]);
      return null;
    }
    renderGate(<AmenityScreen Scanner={FakeScanner} scanSupported />, { cache: { units } });
    expect(await screen.findByTestId('gate-amenity-row')).toHaveTextContent('Booked');
    fireEvent.click(screen.getByRole('button', { name: /Scan QR/ }));
    expect(await screen.findByTestId('gate-amenity-done')).toHaveTextContent('Checked in: Clubhouse, A-101');
    expect(api.last('POST', '/gate/amenity-bookings/check-in')?.body).toEqual({ qrToken: TOKEN });
    const call = api.fn.mock.calls.find(c => String(c[0]).includes('/check-in'));
    expect(keyOf(call)).toMatch(/^[0-9a-f-]{36}$/);
    await waitFor(() => expect(screen.getByTestId('gate-amenity-row')).toHaveTextContent('Checked in'));
  });

  it('booking number and flat; a closed window gives a plain sentence', async () => {
    const api = mockApi({
      'GET /gate/amenity-bookings/today': ok([]),
      'POST /gate/amenity-bookings/check-in': err(422, 'CHECKIN_WINDOW_CLOSED'),
    });
    renderGate(<AmenityScreen scanSupported={false} />, { cache: { units } });
    const form = await screen.findByTestId('gate-amenity-form');
    fireEvent.click(within(form).getByRole('button', { name: /Check in$/ }));
    expect(await screen.findByTestId('gate-daily-error')).toHaveTextContent('Type the booking number');
    fireEvent.change(within(form).getByLabelText('Booking number'), {
      target: { value: 'bkg/2026-27/000123' },
    });
    fireEvent.click(within(form).getByRole('button', { name: 'A-101' }));
    fireEvent.click(within(form).getByRole('button', { name: /Check in$/ }));
    await waitFor(() =>
      expect(screen.getByTestId('gate-daily-error')).toHaveTextContent(
        'Too early or too late for this booking.',
      ),
    );
    expect(api.last('POST', '/gate/amenity-bookings/check-in')?.body).toEqual({
      bookingNo: 'BKG/2026-27/000123',
      unitLabel: 'A-101',
    });
  });

  it('offline: check-in is not offered, today’s stored list is shown', async () => {
    mockApi({ 'GET /gate/amenity-bookings/today': ok([booking()]) });
    const engine = testEngine({ cache: { units } });
    const first = renderGate(<AmenityScreen scanSupported={false} />, {}, engine);
    await screen.findByTestId('gate-amenity-row');
    await waitFor(async () => expect(await loadList(engine, 'amenityToday')).not.toBeNull());
    first.unmount();
    engine.fake.setOnline(false);
    renderGate(<AmenityScreen scanSupported={false} />, {}, engine);
    expect(await screen.findByTestId('gate-daily-online-only')).toHaveTextContent(
      'Check-in needs the internet',
    );
    expect(screen.queryByTestId('gate-amenity-form')).not.toBeInTheDocument();
    expect(await screen.findByTestId('gate-amenity-row')).toHaveTextContent('Clubhouse · A-101');
  });
});
