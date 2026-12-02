import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, futureIso, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { ApiError } from '@/lib/apiClient';
import { GateAmenitiesScreen, outcomeOf } from './GateAmenitiesScreen';
import { canScan } from './QrScanner';

vi.mock('next/navigation', () => navigationMock());
// the camera is not available in jsdom: the scanner stub hands back what a QR would contain
const scanText = { current: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567' };
vi.mock('./QrScanner', () => ({
  canScan: () => false,
  QrScanner: ({ onResult }: { onResult: (t: string) => void }) => (
    <button onClick={() => onResult(scanText.current)}>Simulate scan</button>
  ),
}));
beforeEach(() => {
  resetAll();
  scanText.current = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
});

const GUARD = ['gate.amenities.view', 'gate.amenities.edit'];
type Routes = Parameters<typeof mockApi>[0];
function show(routes: Routes, perms = GUARD) {
  signInAs(perms, ['amenities.amenity_catalogue', 'amenities.qr_check_in']);
  const api = mockApi(routes);
  render(<GateAmenitiesScreen />);
  return api;
}
const row = (over: object = {}) => ({
  id: 9001,
  bookingNo: 'BKG/2026-27/000123',
  amenityName: 'Clubhouse hall',
  unitLabel: 'A-1203',
  bookerFirstName: 'Asha',
  slotLabel: '17:00–21:00',
  startAt: futureIso(-600),
  endAt: futureIso(3 * 3600),
  headcount: 40,
  status: 'CONFIRMED',
  ...over,
});
const checkedIn = {
  id: 9001,
  bookingNo: 'BKG/2026-27/000123',
  amenityName: 'Clubhouse hall',
  unitLabel: 'A-1203',
  slotLabel: '17:00–21:00',
  status: 'CHECKED_IN',
  checkedInAt: new Date().toISOString(),
  headcount: 40,
  actualHeadcount: 38,
};

describe('Gate amenity check-in (11.6)', () => {
  it('lists today and checks a row in by booking number and flat, without amounts', async () => {
    const api = show({
      'GET /gate/amenity-bookings/today': ok([
        row(),
        row({ id: 9002, bookingNo: 'BKG/2026-27/000124', status: 'CANCELLED' }),
      ]),
      'POST /gate/amenity-bookings/check-in': ok(checkedIn),
    });
    const list = await screen.findByRole('list', { name: 'Today’s bookings' });
    expect(within(list).getAllByText('Clubhouse hall · A-1203')).toHaveLength(2);
    expect(within(list).getAllByText(/Asha · 40 people/)).toHaveLength(2);
    expect(list).not.toHaveTextContent('₹');
    expect(screen.queryByRole('button', { name: 'Check in BKG/2026-27/000124' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Check in BKG/2026-27/000123' }));
    expect(await screen.findByText('Checked in')).toBeInTheDocument();
    expect(screen.getByText(/38 people/)).toBeInTheDocument();
    expect(api.last('POST', '/gate/amenity-bookings/check-in')?.body).toEqual({
      bookingNo: 'BKG/2026-27/000123',
      unitLabel: 'A-1203',
    });
  });

  it('checks in from a scanned QR with the headcount, and refuses a QR that is not a pass', async () => {
    const api = show({
      'GET /gate/amenity-bookings/today': ok([]),
      'POST /gate/amenity-bookings/check-in': ok(checkedIn),
    });
    expect(await screen.findByText('No bookings today')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('People (optional)'), '38');
    await userEvent.click(screen.getByRole('button', { name: 'Scan QR' }));
    await userEvent.click(screen.getByRole('button', { name: 'Simulate scan' }));
    expect(await screen.findByText('Checked in')).toBeInTheDocument();
    expect(screen.getByText(/· 38 people/)).toBeInTheDocument();
    expect(api.last('POST', '/gate/amenity-bookings/check-in')?.body).toEqual({
      qrToken: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',
      actualHeadcount: 38,
    });
    scanText.current = 'https://example.com';
    await userEvent.click(screen.getByRole('button', { name: 'Scan QR' }));
    await userEvent.click(screen.getByRole('button', { name: 'Simulate scan' }));
    expect(await screen.findByText('This QR code is not a booking pass')).toBeInTheDocument();
    expect(api.calls.filter(c => c.method === 'POST')).toHaveLength(1);
  });

  it('shows amber "Too early" and red "Cancelled" from the booking number form', async () => {
    const allowedFrom = futureIso(3600);
    show({
      'GET /gate/amenity-bookings/today': ok([]),
      'POST /gate/amenity-bookings/check-in': [
        err(422, 'CHECKIN_WINDOW_CLOSED', [
          { field: 'startAt', message: 'early', allowedFrom, allowedUntil: futureIso(7200) },
        ]),
        err(409, 'INVALID_STATE'),
      ],
    });
    await screen.findByText('No bookings today');
    const submit = screen.getByRole('button', { name: 'Check in' });
    await userEvent.type(screen.getByLabelText('Booking number'), 'bkg/2026-27/000123');
    expect(submit).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Flat'), 'A-1203');
    await userEvent.click(submit);
    const early = await screen.findByText(/^Too early, allowed from \d\d:\d\d$/);
    expect(early.closest('[role="alert"]')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Check in' }));
    expect(await screen.findByText(/Cancelled or closed booking/)).toBeInTheDocument();
  });

  it('marks a no-show for a facility manager, reading the version first', async () => {
    const api = show(
      {
        'GET /gate/amenity-bookings/today': ok([row()]),
        'GET /bookings/9001': ok({ id: 9001, version: 4 }),
        'POST /bookings/9001/no-show': ok({ id: 9001, status: 'NO_SHOW' }),
      },
      ['gate.amenities.view', 'amenities.bookings.edit'],
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Mark no-show BKG/2026-27/000123' }));
    await waitFor(() => expect(api.last('POST', '/bookings/9001/no-show')?.body).toEqual({ version: 4 }));
    expect(await screen.findByText('BKG/2026-27/000123 marked no-show')).toBeInTheDocument();
    // view-only: no check-in controls
    expect(screen.queryByRole('button', { name: 'Scan QR' })).toBeNull();
  });

  it('is hidden without the gate permission', async () => {
    show({}, ['resident.home.view']);
    expect(await screen.findByText('You do not have access')).toBeInTheDocument();
  });

  it('maps errors to plain results', () => {
    expect(outcomeOf(new TypeError('offline')).title).toBe('No connection');
    expect(outcomeOf(new ApiError(404, 'CHECKIN_TOKEN_INVALID', 'x')).title).toMatch(/Booking not found/);
    const late = outcomeOf(
      new ApiError(422, 'CHECKIN_WINDOW_CLOSED', 'x', [
        { field: 'startAt', message: 'x', allowedFrom: futureIso(-7200), allowedUntil: futureIso(-60) },
      ]),
    );
    expect(late.tone).toBe('bad');
    expect(late.title).toMatch(/^Too late/);
    expect(canScan()).toBe(false);
  });
});
