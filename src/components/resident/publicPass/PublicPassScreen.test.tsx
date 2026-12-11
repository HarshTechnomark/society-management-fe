import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, ok, resetAll } from '@/test/helpers';
import { mapPublicPass } from '@/services/publicPass.service';
import { PublicPassScreen } from './PublicPassScreen';

vi.mock('qrcode', () => ({ default: { toDataURL: async () => 'data:image/png;base64,QR' } }));

/** The BE contract of `GET /public/passes/:token`. */
const raw = (over: Record<string, unknown> = {}) => ({
  societyName: 'Sky Heights CHS',
  visitorName: 'Anil Sharma',
  passType: 'ONE_TIME',
  status: 'ACTIVE',
  validFrom: '2026-12-11T10:00:00.000Z',
  validUntil: '2026-12-11T14:30:00.000Z',
  startDate: null,
  endDate: null,
  daysOfWeek: null,
  windowStart: null,
  windowEnd: null,
  validText: 'Today, 3:30 pm to 8:00 pm',
  guestCount: 2,
  code: '236811',
  qrToken: 'qrTok_123',
  ...over,
});

beforeEach(() => resetAll());

describe('public pass page /p/[token]', () => {
  it('shows the QR from qrToken, the code, validText and the guest count without sign-in', async () => {
    const api = mockApi({ 'GET /public/passes/qrTok_123': ok(raw()) });
    render(<PublicPassScreen token="qrTok_123" />);
    expect(await screen.findByRole('heading', { name: 'Pass for Anil Sharma' })).toBeInTheDocument();
    expect(screen.getByTestId('public-pass-code')).toHaveTextContent('236811');
    expect(
      await screen.findByRole('img', { name: 'QR code of the gate pass for Anil Sharma' }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('pass-valid-text')).toHaveTextContent('Today, 3:30 pm to 8:00 pm');
    expect(screen.getByText('Guests').nextSibling).toHaveTextContent('2');
    expect(screen.getByText('Sky Heights CHS')).toBeInTheDocument();
    expect(api.calls.map(c => c.path)).toEqual(['/public/passes/qrTok_123']);
  });

  it('shows the days and time window of a recurring pass', async () => {
    mockApi({
      'GET /public/passes/r1': ok(
        raw({
          passType: 'RECURRING',
          validText: null,
          startDate: '2026-12-01',
          endDate: '2027-02-28',
          daysOfWeek: ['MON', 'WED', 'FRI'],
          windowStart: '06:00',
          windowEnd: '22:00',
        }),
      ),
    });
    render(<PublicPassScreen token="r1" />);
    expect(await screen.findByText('Regular gate pass')).toBeInTheDocument();
    expect(screen.getByText('Mon, Wed, Fri')).toBeInTheDocument();
    expect(screen.getByText('6:00 am to 10:00 pm')).toBeInTheDocument();
    expect(screen.getByText('1 Dec 2026')).toBeInTheDocument();
    expect(screen.getByText('28 Feb 2027')).toBeInTheDocument();
  });

  it('a cancelled pass has no code and no QR', async () => {
    mockApi({ 'GET /public/passes/t1': ok(raw({ status: 'CANCELLED', code: null, qrToken: null })) });
    render(<PublicPassScreen token="t1" />);
    expect(await screen.findByText('Cancelled')).toBeInTheDocument();
    expect(screen.queryByTestId('public-pass-code')).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it.each([
    [404, 'PASS_NOT_FOUND'],
    [400, 'VALIDATION_FAILED'],
  ])('says plainly when the link is not valid (%s %s)', async (status, code) => {
    mockApi({ 'GET /public/passes/nope': err(status, code) });
    render(<PublicPassScreen token="nope" />);
    expect(await screen.findByRole('heading', { name: 'This pass link is not valid' })).toBeInTheDocument();
  });

  it('maps the contract and never keeps a code for a pass that is not active', () => {
    expect(mapPublicPass(raw({ status: 'USED', code: '111222', qrToken: 'x' }))).toMatchObject({
      status: 'USED',
      code: null,
      qrToken: null,
      passType: 'ONE_TIME',
      guestCount: 2,
    });
  });
});
