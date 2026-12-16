import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useEffect } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { offlineHash } from '@/lib/gate/crypto';
import type { CachedPass } from '@/lib/gate/engine.types';
import { err, mockApi, navigationMock, ok, router } from '@/test/helpers';
import { renderGate, testDevice, testEntry } from '../home/testing';
import type { ScannerProps } from './QrScanner';
import { resetCodeFailures, ScanPassScreen, tokenOf } from './ScanPassScreen';

vi.mock('next/navigation', () => navigationMock());

beforeEach(() => {
  resetCodeFailures();
  router.push.mockReset();
});

const verify = {
  passId: 41,
  passType: 'ONE_TIME',
  unitLabel: 'A-101',
  hostName: 'Neha Shah',
  visitorType: 'GUEST',
  visitorName: 'Anil Shah',
  guestCount: 3,
  entriesUsed: 0,
  maxEntries: 1,
  validFrom: null,
  validUntil: '2026-12-16T16:30:00.000Z',
  startDate: null,
  endDate: null,
  windowStart: null,
  windowEnd: null,
  noteForGuard: 'Parcel for the flat',
  blacklist: null,
};

const cached = (p: Partial<CachedPass>): CachedPass => ({
  id: 41,
  passType: 'ONE_TIME',
  unitId: 11,
  visitorName: 'Anil Shah',
  visitorType: 'GUEST',
  codeHashOffline: '',
  qrNonce: 'nonce-1',
  validFrom: new Date(Date.now() - 3_600_000).toISOString(),
  validUntil: new Date(Date.now() + 3_600_000).toISOString(),
  maxEntries: 1,
  entriesUsed: 0,
  guestCount: 2,
  startDate: null,
  endDate: null,
  daysOfWeek: null,
  windowStart: null,
  windowEnd: null,
  lastUsedDate: null,
  status: 'ACTIVE',
  entriesUsedLocal: 0,
  lastUsedDateLocal: null,
  ...p,
});

function typeCode(code: string) {
  const pad = screen.getByRole('group', { name: 'Or type the 6-digit code' });
  for (const d of code) fireEvent.click(within(pad).getByRole('button', { name: d }));
  fireEvent.click(screen.getByRole('button', { name: 'Check pass' }));
}

describe('Scan Pass online', () => {
  it('checks the code with the server, shows the pass and admits through the engine', async () => {
    const api = mockApi({ 'POST /gate/passes/verify': ok(verify) });
    const respond = vi.fn(async () => ({
      entry: testEntry({ status: 'INSIDE' }),
      pass: { id: 41, status: 'USED', entriesUsed: 1 },
    }));
    const { engine } = renderGate(<ScanPassScreen scanSupported={false} />, { respond });
    expect(screen.getByText('Camera scan is not available. Type the 6-digit code.')).toBeInTheDocument();
    typeCode('482913');
    const card = await screen.findByTestId('gate-pass-card');
    expect(api.last('POST', '/gate/passes/verify')?.body).toEqual({ code: '482913' });
    expect(card).toHaveTextContent('Anil Shah');
    expect(card).toHaveTextContent('Invited by Neha Shah');
    expect(card).toHaveTextContent('Used 0 of 1 times');
    expect(card).toHaveTextContent('Parcel for the flat');
    fireEvent.click(within(card).getByRole('button', { name: 'One person more' }));
    fireEvent.click(within(card).getByRole('button', { name: /Let them in/ }));
    await waitFor(() => expect(screen.getByTestId('gate-takeover')).toHaveAttribute('data-kind', 'APPROVED'));
    expect(engine.fake.items[0]).toMatchObject({
      type: 'PASS_ADMIT',
      status: 'APPLIED',
      payload: { code: '482913', guestCount: 2 },
    });
  });

  it('a server refusal is a plain sentence; a BLOCK on the pass opens Blacklist Hit', async () => {
    mockApi({
      'POST /gate/passes/verify': [
        err(409, 'PASS_USED'),
        ok({ ...verify, blacklist: { entryId: 3, action: 'BLOCK', reason: 'Fight' } }),
      ],
    });
    renderGate(<ScanPassScreen scanSupported={false} />);
    typeCode('482913');
    expect(await screen.findByTestId('gate-pass-error')).toHaveTextContent(
      'This pass was already used. Call the flat.',
    );
    for (let i = 0; i < 6; i++) fireEvent.click(screen.getByRole('button', { name: 'Delete last digit' }));
    typeCode('111111');
    expect(await screen.findByTestId('gate-blacklist-hit')).toHaveTextContent('Reason: Fight');
  });

  it('reads a QR with the camera scanner (lazy, BarcodeDetector) and checks the token', async () => {
    const api = mockApi({ 'POST /gate/passes/verify': ok(verify) });
    function FakeScanner({ onResult }: ScannerProps) {
      useEffect(() => onResult('https://gate.societyapp.in/p/abc_DEF.sig-123'), [onResult]);
      return <p>scanner</p>;
    }
    renderGate(<ScanPassScreen scanSupported Scanner={FakeScanner} />);
    fireEvent.click(screen.getByRole('button', { name: /Open camera/ }));
    expect(await screen.findByTestId('gate-pass-card')).toBeInTheDocument();
    expect(api.last('POST', '/gate/passes/verify')?.body).toEqual({ qrToken: 'abc_DEF.sig-123' });
    expect(tokenOf('not a pass')).toBeNull();
  });
});

describe('Scan Pass offline (BR-27-47)', () => {
  it('checks the code against the cache, admits into the queue and marks the pass used on this tablet', async () => {
    const hash = await offlineHash(testDevice.offlineSalt!, '482913');
    const { engine } = renderGate(<ScanPassScreen scanSupported={false} />, {
      online: false,
      cache: {
        passes: [cached({ codeHashOffline: hash })],
        units: [{ id: 11, label: 'A-101', buildingId: 1, floor: 1, approverCount: 1 }],
      },
    });
    typeCode('482913');
    const card = await screen.findByTestId('gate-pass-card');
    expect(card).toHaveTextContent('A-101');
    expect(card).toHaveTextContent('Checked on this tablet without internet.');
    fireEvent.click(within(card).getByRole('button', { name: /Let them in/ }));
    await waitFor(() => expect(screen.getByTestId('gate-takeover')).toHaveAttribute('data-kind', 'APPROVED'));
    expect(screen.getByTestId('gate-takeover')).toHaveTextContent('Saved on this tablet.');
    expect(engine.fake.items[0]).toMatchObject({
      type: 'PASS_ADMIT',
      status: 'PENDING',
      payload: { code: '482913' },
    });
    expect((await engine.getCache().passes())[0].entriesUsedLocal).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    typeCode('482913');
    expect(await screen.findByTestId('gate-pass-error')).toHaveTextContent('This pass was already used.');
  });

  it('a wrong code says the pass is not valid; 10 wrong codes lock the keypad', async () => {
    renderGate(<ScanPassScreen scanSupported={false} />, { online: false, cache: { passes: [cached({})] } });
    for (let i = 0; i < 10; i++) {
      typeCode('000000');
      await screen.findByTestId('gate-pass-error');
      fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    }
    expect(screen.getByTestId('gate-pass-error')).toHaveTextContent('This pass is not valid.');
    expect(await screen.findByText(/Too many wrong codes. Try again in 5 minutes./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check pass' })).toBeDisabled();
  });

  it('is locked when the cache is EXPIRED', async () => {
    renderGate(<ScanPassScreen scanSupported={false} />, {
      online: false,
      state: { cache: { state: 'EXPIRED', lastBootstrapAt: 1, vehiclesAt: null } },
    });
    typeCode('482913');
    expect(await screen.findByTestId('gate-pass-error')).toHaveTextContent(
      'Pass check is locked because data is too old.',
    );
  });

  it('a network failure during the online check falls back to the cache', async () => {
    const hash = await offlineHash(testDevice.offlineSalt!, '482913');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))),
    );
    renderGate(<ScanPassScreen scanSupported={false} />, {
      cache: { passes: [cached({ codeHashOffline: hash })] },
    });
    typeCode('482913');
    expect(await screen.findByTestId('gate-pass-card')).toHaveTextContent(
      'Checked on this tablet without internet.',
    );
    vi.unstubAllGlobals();
  });
});
