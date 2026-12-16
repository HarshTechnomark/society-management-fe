import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { offlineHandover } from '@/lib/gate/session/handover';
import { rememberTiles, saveVerifier } from '@/lib/gate/session/localGuards';
import { loginResult, tile } from '@/lib/gate/session/testUtils';
import { gateShiftService } from '@/services/gate/shift.service';
import { asInstalledApp, RAVI, renderShell, shellEngine, signedIn, typeDigits } from './testShell';

vi.mock('@/services/gate/shift.service', () => ({
  gateShiftService: { guards: vi.fn(), login: vi.fn(), setPin: vi.fn(), end: vi.fn() },
}));
vi.mock('@/services/auth.service', () => ({
  authService: { logout: vi.fn(), me: vi.fn().mockResolvedValue(null) },
}));

const locked = [...signedIn, { type: 'LOCK' as const }];
const keys = (d: string) => act(() => typeDigits(screen.getByRole, d));

async function engineWithPins(opts = {}) {
  const engine = shellEngine(opts);
  const [db, key] = [await engine.db(), await engine.dataKey()];
  await saveVerifier(db, key, RAVI, '2580', Date.now());
  return engine;
}

beforeEach(() => {
  asInstalledApp();
  vi.mocked(gateShiftService.login).mockReset();
});
afterEach(() => {
  vi.unstubAllGlobals();
  offlineHandover.set(null);
});

describe('Lock screen (BR-27-8, US-27-11)', () => {
  it('shows the guard, a clock, SOS, and the strip stays; the local PIN unlocks offline', async () => {
    const engine = await engineWithPins({ online: false });
    const { session } = renderShell(locked, {}, engine);
    expect(screen.getByTestId('gate-lock')).toHaveTextContent('Locked by Ravi Kumar');
    expect(screen.getByTestId('gate-lock-clock').textContent).toMatch(/^\d{2}:\d{2}$/);
    expect(screen.getByTestId('gate-sos-quick')).toBeInTheDocument();
    expect(screen.getByTestId('gate-sync-dot')).toBeInTheDocument();
    keys('2580');
    await waitFor(() => expect(session.get().phase).toBe('UNLOCKED'));
    expect(gateShiftService.login).not.toHaveBeenCalled();
  });

  it('wrong PINs count down; the fifth locks and offers online sign-in', async () => {
    const engine = await engineWithPins({ online: false });
    const { session } = renderShell(locked, {}, engine);
    keys('1111');
    expect(await screen.findByTestId('gate-lock-error')).toHaveTextContent('Wrong PIN, 4 tries left');
    for (const left of [3, 2, 1]) {
      keys('1111');
      await waitFor(() =>
        expect(screen.getByTestId('gate-lock-error')).toHaveTextContent(
          `Wrong PIN, ${left} ${left === 1 ? 'try' : 'tries'} left`,
        ),
      );
    }
    keys('1111');
    await waitFor(() =>
      expect(screen.getByTestId('gate-lock-error')).toHaveTextContent('Locked for 15 minutes'),
    );
    keys('2580');
    await waitFor(() => expect(screen.getByTestId('gate-lock-error')).toHaveTextContent('Locked for'));
    expect(session.get().phase).toBe('LOCKED');
    act(() => screen.getByRole('button', { name: 'Sign in online instead' }).click());
    expect(session.get()).toMatchObject({ phase: 'LOGGED_OUT', preselectUserId: 31 });
  }, 30_000);

  it('no verifier: offline explains; online the server checks the PIN', async () => {
    const offline = shellEngine({ online: false });
    renderShell(locked, {}, offline);
    keys('2580');
    expect(await screen.findByTestId('gate-lock-error')).toHaveTextContent(
      'This tablet cannot check your PIN without the internet.',
    );
    expect(screen.getByRole('button', { name: 'Sign in online instead' })).toBeInTheDocument();
  });

  it('no verifier, online: unlocks through the server login', async () => {
    vi.mocked(gateShiftService.login).mockResolvedValue(loginResult());
    const { session } = renderShell(locked);
    keys('2580');
    await waitFor(() => expect(session.get().phase).toBe('UNLOCKED'));
    expect(gateShiftService.login).toHaveBeenCalledWith({ userId: 31, pin: '2580', language: 'en' });
  });

  it('offline handover: the next guard picks a tile and their local PIN makes them the local actor', async () => {
    const engine = await engineWithPins({ online: false });
    const db = await engine.db();
    await rememberTiles(db, [tile(31, 'Ravi Kumar'), tile(40, 'Anil Shah'), tile(41, 'New Guard')]);
    await saveVerifier(db, await engine.dataKey(), { userId: 40, name: 'Anil Shah' }, '1357', Date.now());
    offlineHandover.set({ outgoing: RAVI, clientEventId: 'c-1', at: 1 });
    const { session } = renderShell(locked, {}, engine);
    expect(screen.getByText('✓ Handover saved')).toBeInTheDocument();
    const anil = await screen.findByTestId('gate-guard-40');
    expect(screen.queryByTestId('gate-guard-31')).not.toBeInTheDocument();
    expect(screen.getByTestId('gate-guard-41')).toBeDisabled();
    expect(screen.getByTestId('gate-guard-41')).toHaveTextContent('Internet needed to start your shift');
    act(() => anil.click());
    expect(screen.getByText('Anil Shah, enter your PIN')).toBeInTheDocument();
    keys('1357');
    await waitFor(() => expect(session.get().phase).toBe('UNLOCKED'));
    expect(session.get()).toMatchObject({ guard: RAVI, localActor: { userId: 40, name: 'Anil Shah' } });
    expect(engine.fake.session).toMatchObject({ userId: 31, localActorUserId: 40 });
  });
});

describe('SOS from the Lock screen (US-27-06)', () => {
  it('online: SOS_RAISE goes through the engine and the SOS card shows', async () => {
    const { engine } = renderShell(locked, { respond: () => ({ id: 1 }) });
    act(() => screen.getByTestId('gate-sos-quick').click());
    expect(screen.getByTestId('gate-sos-dialog')).toHaveTextContent('Raise SOS?');
    act(() => screen.getByRole('button', { name: 'Fire' }).click());
    expect(await screen.findByTestId('gate-takeover')).toHaveTextContent('SOS sent. Help is on the way.');
    expect(engine.fake.items[0]).toMatchObject({ type: 'SOS_RAISE', status: 'APPLIED' });
    expect(engine.fake.items[0].payload).toMatchObject({ category: 'FIRE' });
  });

  it('offline: queued and the SOS Offline card with Call 112 and the society numbers', async () => {
    const { engine } = renderShell(locked, { online: false });
    act(() => screen.getByTestId('gate-sos-quick').click());
    act(() => screen.getByRole('button', { name: 'Medical' }).click());
    const card = await screen.findByTestId('gate-sos-offline');
    expect(screen.getByRole('link', { name: 'Call 112' })).toHaveAttribute('href', 'tel:112');
    expect(card).toHaveTextContent('Call Society office · 02012345678');
    expect(engine.fake.items[0]).toMatchObject({ type: 'SOS_RAISE', status: 'PENDING' });
  });
});
