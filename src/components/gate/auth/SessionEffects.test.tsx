import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/apiClient';
import { gateSignals } from '@/lib/gate/api';
import { setMe } from '@/lib/auth';
import { localeStore, setUiLocale } from '@/lib/i18n';
import { sampleMe } from '@/test/helpers';
import { loginResult } from '@/lib/gate/session/testUtils';
import { gateShiftService } from '@/services/gate/shift.service';
import { asInstalledApp, config, paired, renderShell, shellEngine, signedIn, typeDigits } from './testShell';

vi.mock('@/services/gate/shift.service', () => ({
  gateShiftService: { guards: vi.fn().mockResolvedValue([]), login: vi.fn(), setPin: vi.fn(), end: vi.fn() },
}));
vi.mock('@/services/auth.service', () => ({
  authService: { logout: vi.fn(), me: vi.fn().mockResolvedValue(null) },
}));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('idle lock (BR-27-8, T27-40)', () => {
  beforeEach(() => asInstalledApp());

  it('locks after console.idleLockSeconds without a touch; a touch restarts the count', async () => {
    vi.useFakeTimers();
    const engine = shellEngine({ cache: { config: config({ idleLockSeconds: 30 }) } });
    const { session } = renderShell(signedIn, {}, engine);
    await act(async () => undefined); // config read
    act(() => vi.advanceTimersByTime(29_000));
    act(() => {
      window.dispatchEvent(new Event('pointerdown'));
    });
    act(() => vi.advanceTimersByTime(29_000));
    expect(session.get().phase).toBe('UNLOCKED');
    act(() => vi.advanceTimersByTime(1_000));
    expect(session.get().phase).toBe('LOCKED');
    expect(screen.getByTestId('gate-lock')).toBeInTheDocument();
  });

  it('never locks on Shift Login', () => {
    vi.useFakeTimers();
    const { session } = renderShell(paired);
    act(() => vi.advanceTimersByTime(3_600_000));
    expect(session.get().phase).toBe('LOGGED_OUT');
  });
});

describe('kiosk help (BR-27-11)', () => {
  it('covers the console when it is neither installed nor fullscreen; SOS stays; Go full screen fixes it', async () => {
    asInstalledApp(false);
    const request = vi.fn(async () => {
      Object.defineProperty(document, 'fullscreenElement', { value: document.body, configurable: true });
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      value: request,
      configurable: true,
    });
    renderShell(signedIn);
    const card = await screen.findByTestId('gate-kiosk-help');
    expect(card).toHaveTextContent('The gate console works only as the installed app or in full screen.');
    expect(card.querySelector('[data-testid="gate-sos-quick"]')).not.toBeNull();
    act(() => screen.getAllByRole('button', { name: 'Go full screen' })[0].click());
    await waitFor(() => expect(screen.queryByTestId('gate-kiosk-help')).not.toBeInTheDocument());
    expect(request).toHaveBeenCalled();
    Object.defineProperty(document, 'fullscreenElement', { value: null, configurable: true });
  });

  it('not shown when the society does not require fullscreen, nor before sign-in', async () => {
    asInstalledApp(false);
    renderShell(signedIn, { cache: { config: config({ requireFullscreen: false }) } });
    await act(async () => undefined);
    expect(screen.queryByTestId('gate-kiosk-help')).not.toBeInTheDocument();
  });

  it('not shown on Shift Login', async () => {
    asInstalledApp(false);
    renderShell(paired);
    await act(async () => undefined);
    expect(screen.queryByTestId('gate-kiosk-help')).not.toBeInTheDocument();
  });
});

describe('wake lock (BR-27-12)', () => {
  it('held while signed in, released at sign-out', async () => {
    asInstalledApp();
    const release = vi.fn(async () => undefined);
    const request = vi.fn(async () => ({ released: false, release }));
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
    const { session } = renderShell(signedIn);
    await waitFor(() => expect(request).toHaveBeenCalledWith('screen'));
    act(() => session.dispatch({ type: 'SIGNED_OUT' }));
    expect(release).toHaveBeenCalled();
    Object.defineProperty(navigator, 'wakeLock', { value: undefined, configurable: true });
  });
});

describe('re-auth (BR-27-5)', () => {
  it('401 REAUTH_REQUIRED opens a PIN dialog that logs the same guard in again', async () => {
    asInstalledApp();
    vi.mocked(gateShiftService.login).mockResolvedValue(loginResult());
    renderShell(signedIn);
    act(() => gateSignals.emit('reauthRequired', new ApiError(401, 'REAUTH_REQUIRED', 'x')));
    expect(screen.getByTestId('gate-reauth')).toHaveTextContent('Enter your PIN to continue');
    act(() => typeDigits(screen.getByRole, '2580'));
    await waitFor(() => expect(screen.queryByTestId('gate-reauth')).not.toBeInTheDocument());
    expect(gateShiftService.login).toHaveBeenCalledWith({ userId: 31, pin: '2580', language: 'en' });
  });
});

describe('after a reload (BR-27-8, BR-27-55)', () => {
  const gateMe = (sessionId = 5531, userId = 31) =>
    sampleMe({ session: { ...sampleMe().session, id: sessionId, clientApp: 'GATE' } }, { id: userId });
  beforeEach(() => {
    asInstalledApp();
    setMe(gateMe());
  });
  afterEach(async () => {
    setMe(null);
    await setUiLocale('en-IN');
  });
  const lockedFor = async (engine: ReturnType<typeof shellEngine>) =>
    (await (await engine.db()).get('meta', 'lockedFor')) as { value: unknown } | undefined;

  it('a reload while locked opens the Lock screen again; unlocking clears it', async () => {
    const engine = shellEngine();
    const first = renderShell(signedIn, {}, engine);
    act(() => first.session.dispatch({ type: 'LOCK' }));
    await waitFor(async () =>
      expect(await lockedFor(engine)).toMatchObject({ value: { userId: 31, sessionId: 5531 } }),
    );
    first.unmount();
    // the boot goes BOOT → LOGGED_OUT (paired) → UNLOCKED (server session): the Lock screen comes back
    const second = renderShell([], {}, engine);
    act(() => second.session.dispatch(paired[0]));
    await act(async () => undefined);
    act(() => second.session.dispatch(signedIn[1]));
    await waitFor(() => expect(second.session.get().phase).toBe('LOCKED'));
    expect(screen.getByTestId('gate-lock')).toBeInTheDocument();
    expect(await lockedFor(engine)).toBeDefined();
    act(() => second.session.dispatch({ type: 'UNLOCK' }));
    await waitFor(async () => expect(await lockedFor(engine)).toBeUndefined());
  });

  it('the 15-minute local PIN lockout is shown on the Lock screen after the reload', async () => {
    const engine = shellEngine();
    const db = await engine.db();
    await db.put('meta', { key: 'lockedFor', value: { userId: 31, sessionId: 5531 } });
    await db.put('guards', {
      userId: 31,
      name: 'Ravi Kumar',
      hasPin: true,
      validUntil: Date.now() + 3_600_000,
      failedCount: 5,
      lockedUntil: Date.now() + 14 * 60_000,
    });
    renderShell(signedIn, {}, engine);
    expect(await screen.findByText(/Locked for 14 minutes/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sign in online instead/ })).toBeInTheDocument();
  });

  it('a fresh sign-in (another server session) is not locked by an old lock, and clears it', async () => {
    const engine = shellEngine();
    const db = await engine.db();
    await db.put('meta', { key: 'lockedFor', value: { userId: 31, sessionId: 999 } });
    const { session } = renderShell(paired, {}, engine);
    await act(async () => undefined);
    act(() => session.dispatch(signedIn[1]));
    await waitFor(async () => expect(await lockedFor(engine)).toBeUndefined());
    expect(session.get().phase).toBe('UNLOCKED');
  });

  it('Sign in online instead, then a sign-in on Shift Login: not locked again', async () => {
    const engine = shellEngine();
    const { session } = renderShell(signedIn, {}, engine);
    act(() => session.dispatch({ type: 'LOCK' }));
    await waitFor(async () => expect(await lockedFor(engine)).toBeDefined());
    act(() => session.dispatch({ type: 'SIGNED_OUT', preselectUserId: 31 }));
    await act(async () => undefined);
    act(() => session.dispatch(signedIn[1]));
    await waitFor(async () => expect(await lockedFor(engine)).toBeUndefined());
    expect(session.get().phase).toBe('UNLOCKED');
  });

  it('language per guard: own language on sign-in and for a relief guard; only the guard who changes it is saved', async () => {
    const engine = shellEngine();
    const db = await engine.db();
    await db.put('meta', { key: 'guardLanguages', value: { '40': 'en-IN' } });
    const { session } = renderShell(signedIn, {}, engine);
    await act(async () => undefined);
    // Ravi switches to Hindi on the strip
    await act(async () => setUiLocale('hi-IN'));
    await waitFor(async () =>
      expect(await db.get('meta', 'guardLanguages')).toMatchObject({
        value: { '31': 'hi-IN', '40': 'en-IN' },
      }),
    );
    // offline handover: Mukesh takes over as relief guard → his own English
    act(() => session.dispatch({ type: 'LOCK' }));
    act(() => session.dispatch({ type: 'LOCAL_ACTOR', actor: { userId: 40, name: 'Mukesh' } }));
    await waitFor(() => expect(localeStore.get()).toBe('en-IN'));
    await act(async () => undefined);
    expect(await db.get('meta', 'guardLanguages')).toMatchObject({ value: { '31': 'hi-IN', '40': 'en-IN' } });
  });

  it('a language picked on Shift Login is saved for the guard who signs in; otherwise their own comes back', async () => {
    const engine = shellEngine();
    const db = await engine.db();
    await db.put('meta', { key: 'guardLanguages', value: { '31': 'mr-IN' } });
    const first = renderShell(paired, {}, engine);
    await act(async () => undefined);
    act(() => first.session.dispatch(signedIn[1]));
    await waitFor(() => expect(localeStore.get()).toBe('mr-IN'));
    first.unmount();
    await act(async () => setUiLocale('en-IN'));
    const second = renderShell(paired, {}, engine);
    await act(async () => undefined);
    await act(async () => setUiLocale('gu-IN')); // tapped on the language tile
    act(() => second.session.dispatch(signedIn[1]));
    await waitFor(async () =>
      expect(await db.get('meta', 'guardLanguages')).toMatchObject({ value: { '31': 'gu-IN' } }),
    );
    expect(localeStore.get()).toBe('gu-IN');
  });
});
