import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/apiClient';
import { rememberTiles, verifyLocalPin } from '@/lib/gate/session/localGuards';
import { loginResult, tile } from '@/lib/gate/session/testUtils';
import { setUiLocale } from '@/lib/i18n';
import { authService } from '@/services/auth.service';
import { gateShiftService } from '@/services/gate/shift.service';
import { asInstalledApp, paired, renderShell, shellEngine, typeDigits } from './testShell';

vi.mock('@/services/gate/shift.service', () => ({
  gateShiftService: { guards: vi.fn(), login: vi.fn(), setPin: vi.fn(), end: vi.fn() },
}));
vi.mock('@/services/auth.service', () => ({
  authService: { sendOtp: vi.fn(), verifyOtp: vi.fn(), logout: vi.fn(), me: vi.fn().mockResolvedValue(null) },
}));

const guards = vi.mocked(gateShiftService.guards);
const login = vi.mocked(gateShiftService.login);
const TILES = [
  tile(31, 'Ravi Kumar', { rosteredNow: true }),
  tile(32, 'Suresh Patil', { hasPin: false }),
  tile(33, 'Anil Shah', { pinLocked: true }),
];
const keys = (d: string) => act(() => typeDigits(screen.getByRole, d));

beforeEach(() => {
  asInstalledApp();
  guards.mockReset().mockResolvedValue(TILES);
  login.mockReset();
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await setUiLocale('en-IN');
});

describe('Shift Login (F02, US-27-02)', () => {
  it('guard tiles with status words; PIN login signs in and saves the local verifier', async () => {
    login.mockResolvedValue(loginResult());
    const { engine } = renderShell(paired);
    expect(await screen.findByTestId('gate-guard-31')).toHaveTextContent('✓ On duty now');
    expect(screen.getByTestId('gate-guard-32')).toHaveTextContent('First time: set your PIN');
    expect(screen.getByTestId('gate-guard-33')).toBeDisabled();
    const g = await screen.findByTestId('gate-guard-31');
    act(() => g.click());
    expect(screen.getByText('Ravi Kumar, enter your 4-digit PIN')).toBeInTheDocument();
    keys('2580');
    await waitFor(() => expect(screen.getByText('Gate home page')).toBeInTheDocument());
    expect(login).toHaveBeenCalledWith({ userId: 31, pin: '2580', language: 'en' });
    expect(screen.getByTestId('gate-strip-guard')).toHaveTextContent('Ravi Kumar');
    const r = await verifyLocalPin(await engine.db(), await engine.dataKey(), 31, '2580', Date.now());
    expect(r).toEqual({ ok: true });
  });

  it('shows the saved tiles while the list loads', async () => {
    guards.mockReturnValue(new Promise(() => undefined));
    const engine = shellEngine();
    await rememberTiles(await engine.db(), [tile(40, 'Saved Guard')]);
    renderShell(paired, {}, engine);
    expect(await screen.findByTestId('gate-guard-40')).toHaveTextContent('Saved Guard');
    expect(screen.getByTestId('gate-login-load')).toHaveTextContent(
      'Showing the saved list. Checking for changes…',
    );
  });

  it('the picked language goes with the login', async () => {
    login.mockResolvedValue(loginResult());
    renderShell(paired);
    act(() => screen.getByRole('button', { name: 'हिन्दी' }).click());
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /हिन्दी/ })).toHaveAttribute('aria-pressed', 'true'),
    );
    const g = await screen.findByTestId('gate-guard-31');
    act(() => g.click());
    keys('2580');
    await waitFor(() => expect(login).toHaveBeenCalledWith(expect.objectContaining({ language: 'hi' })));
  });

  it('a wrong PIN says how many tries are left; a lock says for how long', async () => {
    login
      .mockRejectedValueOnce(
        new ApiError(401, 'PIN_INVALID', 'x', [{ field: 'pin', message: 'Wrong PIN', attemptsLeft: 2 }]),
      )
      .mockRejectedValueOnce(
        new ApiError(429, 'PIN_LOCKED', 'x', [
          { field: 'pin', message: 'Locked', lockedUntil: new Date(Date.now() + 15 * 60_000).toISOString() },
        ]),
      );
    renderShell(paired);
    const g = await screen.findByTestId('gate-guard-31');
    act(() => g.click());
    keys('1111');
    expect(await screen.findByTestId('gate-login-error')).toHaveTextContent('Wrong PIN, 2 tries left');
    expect(screen.getByTestId('gate-pin-dots')).toHaveAttribute('data-count', '0');
    keys('1112');
    await waitFor(() =>
      expect(screen.getByTestId('gate-login-error')).toHaveTextContent('Locked for 15 minutes'),
    );
  });

  it('on duty on another tablet: asks, then the PIN again with takeOver', async () => {
    login.mockRejectedValueOnce(new ApiError(409, 'GUARD_ON_DUTY_ELSEWHERE', 'x'));
    login.mockResolvedValueOnce(loginResult());
    renderShell(paired);
    const g = await screen.findByTestId('gate-guard-31');
    act(() => g.click());
    keys('2580');
    expect(await screen.findByTestId('gate-takeover-ask')).toHaveTextContent(
      'You are on duty on another tablet. Take over here?',
    );
    act(() => screen.getByRole('button', { name: 'Take over here' }).click());
    expect(screen.getByText('Enter your PIN again to take over')).toBeInTheDocument();
    keys('2580');
    await waitFor(() => expect(screen.getByText('Gate home page')).toBeInTheDocument());
    expect(login.mock.calls[1][0]).toMatchObject({ userId: 31, takeOver: true });
  });

  it('first time: mobile OTP, then a new PIN twice, then login', async () => {
    vi.mocked(authService.sendOtp).mockResolvedValue({
      challengeId: 'otp_x',
      maskedMobile: '98XXXXX210',
    } as never);
    vi.mocked(authService.verifyOtp).mockResolvedValue({
      status: 'SIGNED_IN',
      me: { user: { id: 32 } },
    } as never);
    vi.mocked(gateShiftService.setPin).mockResolvedValue({ deviceId: 14, userId: 32, setAt: 'x' });
    login.mockResolvedValue(loginResult(32, 'Suresh Patil'));
    renderShell(paired);
    const g = await screen.findByTestId('gate-guard-32');
    act(() => g.click());
    expect(screen.getByTestId('gate-first-time')).toHaveTextContent('First-time sign-in for Suresh Patil');
    keys('9876543210');
    expect(screen.getByTestId('gate-mobile-value')).toHaveTextContent('9876543210');
    act(() => screen.getByRole('button', { name: 'Send code' }).click());
    await waitFor(() => expect(authService.sendOtp).toHaveBeenCalled());
    expect(await screen.findByText('Type the 6-digit code sent to 98XXXXX210')).toBeInTheDocument();
    expect(authService.sendOtp).toHaveBeenCalledWith('9876543210', 'LOGIN');
    keys('123456');
    act(() => screen.getByRole('button', { name: 'Check code' }).click());
    expect(await screen.findByText('Pick a 4-digit PIN')).toBeInTheDocument();
    keys('1234');
    expect(screen.getByRole('alert')).toHaveTextContent('too easy to guess');
    keys('2580');
    expect(screen.getByText('Type the same PIN again')).toBeInTheDocument();
    keys('2581');
    expect(screen.getByRole('alert')).toHaveTextContent('The two PINs are not the same');
    keys('2580');
    keys('2580');
    await waitFor(() => expect(screen.getByText('Gate home page')).toBeInTheDocument());
    expect(gateShiftService.setPin).toHaveBeenCalledWith({ pin: '2580', confirmPin: '2580' });
    expect(login).toHaveBeenCalledWith({ userId: 32, pin: '2580', language: 'en' });
  });

  it('after a lost session the guard is preselected', async () => {
    renderShell([
      ...paired,
      { type: 'SIGNED_IN', guard: { userId: 31, name: 'Ravi Kumar' } },
      { type: 'SESSION_LOST' },
    ]);
    expect(await screen.findByText('Ravi Kumar, enter your 4-digit PIN')).toBeInTheDocument();
    act(() => screen.getByRole('button', { name: 'Not you? Pick your name' }).click());
    expect(screen.getByTestId('gate-guard-32')).toBeInTheDocument();
  });

  it('offline: says shift login needs the internet, with Try again', async () => {
    guards.mockRejectedValue(new ApiError(0, 'NETWORK_ERROR', 'x'));
    renderShell(paired);
    expect(await screen.findByText(/No internet. Shift login needs the internet./)).toBeInTheDocument();
    guards.mockResolvedValue(TILES);
    act(() => screen.getByRole('button', { name: 'Try again' }).click());
    expect(await screen.findByTestId('gate-guard-31')).toBeInTheDocument();
  });

  it('a revoked device moves to Device Revoked', async () => {
    login.mockRejectedValue(new ApiError(401, 'DEVICE_REVOKED', 'x'));
    renderShell(paired);
    const g = await screen.findByTestId('gate-guard-31');
    act(() => g.click());
    keys('2580');
    expect(await screen.findByTestId('gate-revoked')).toBeInTheDocument();
  });
});
