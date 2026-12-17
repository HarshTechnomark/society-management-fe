import { act, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PERMISSIONS } from '@/constants/permissions';
import { setMe } from '@/lib/auth';
import { gateSafetyService } from '@/services/gate/safety.service';
import { sampleMe } from '@/test/helpers';
import { createFakeEngine } from '@/lib/gate/fakeEngine';
import { useTakeover } from '@/lib/gate/GateProvider';
import { gateSignals } from '@/lib/gate/api';
import { ApiError } from '@/lib/apiClient';
import { createSessionStore, type SessionEvent } from '@/lib/gate/sessionState';
import { gatePrefs } from '@/lib/gate/theme';
import { GateShell } from './GateShell';

const device = {
  deviceId: 14,
  societyId: 2,
  societyName: 'Green Park CHS',
  timezone: 'Asia/Kolkata',
  gateId: 77,
  gateName: 'Main Gate',
  passPublicKey: 'pk',
  offlineSalt: null,
};

function setup(events: SessionEvent[] = [], engine = createFakeEngine()) {
  const session = createSessionStore();
  events.forEach(e => session.dispatch(e));
  const utils = render(
    <GateShell engine={engine} session={session} boot={false}>
      <p>Gate home page</p>
    </GateShell>,
  );
  return { ...utils, session, engine };
}
const signedIn: SessionEvent[] = [
  { type: 'PAIRED', device },
  { type: 'SIGNED_IN', guard: { userId: 31, name: 'Ravi Kumar' } },
];

afterEach(() => {
  gatePrefs.reset();
  document.documentElement.style.fontSize = '';
});

describe('GateShell router', () => {
  it('shows the splash while booting', () => {
    setup();
    expect(screen.getByTestId('gate-boot')).toBeInTheDocument();
    expect(screen.queryByText('Gate home page')).not.toBeInTheDocument();
  });

  it('not paired → Pairing; revoked → Device Revoked; no session → Shift Login', async () => {
    const { session } = setup([{ type: 'NOT_PAIRED', at: 1 }]);
    // Pairing and Device Revoked are lazy chunks (BR-27-64)
    expect(await screen.findByTestId('gate-pairing')).toBeInTheDocument();
    expect(
      screen.getByText('This tablet is not paired. Ask your supervisor for a pairing code.'),
    ).toBeInTheDocument();
    act(() => session.dispatch({ type: 'PAIRED', device }));
    expect(screen.getByTestId('gate-shift-login')).toBeInTheDocument();
    expect(screen.getByTestId('gate-strip-site')).toHaveTextContent('Green Park CHS · Main Gate');
    act(() => session.dispatch({ type: 'REVOKED' }));
    expect(await screen.findByTestId('gate-revoked')).toBeInTheDocument();
  });

  it('signed in → the page, with the guard in the strip; locked → Lock over the still-mounted page', () => {
    const { session } = setup(signedIn);
    expect(screen.getByText('Gate home page')).toBeVisible();
    expect(screen.getByTestId('gate-strip-guard')).toHaveTextContent('Guard: Ravi Kumar');
    act(() => session.dispatch({ type: 'LOCK' }));
    expect(screen.getByTestId('gate-lock')).toBeInTheDocument();
    expect(screen.getByText('Gate home page')).toBeInTheDocument();
    expect(screen.getByText('Gate home page').closest('[aria-hidden="true"]')).not.toBeNull();
    act(() => session.dispatch({ type: 'UNLOCK' }));
    expect(screen.queryByTestId('gate-lock')).not.toBeInTheDocument();
  });

  it('a server signal moves the console: session lost → Shift Login, revoked → Device Revoked', async () => {
    setup(signedIn);
    act(() => gateSignals.emit('sessionLost', new ApiError(401, 'UNAUTHENTICATED', 'x')));
    expect(screen.getByTestId('gate-shift-login')).toBeInTheDocument();
    act(() => gateSignals.emit('revoked', new ApiError(401, 'DEVICE_REVOKED', 'x')));
    expect(await screen.findByTestId('gate-revoked')).toBeInTheDocument();
  });

  it('engine events move the console too', async () => {
    const { engine } = setup(signedIn);
    act(() => engine.fake.emit('notPaired', { since: 1 }));
    expect(await screen.findByTestId('gate-pairing')).toBeInTheDocument();
  });

  it('tells the engine who is signed in', () => {
    const { engine, session } = setup(signedIn);
    expect(engine.fake.session).toEqual({ deviceId: 14, societyId: 2, userId: 31, localActorUserId: null });
    act(() => session.dispatch({ type: 'SIGNED_OUT' }));
    expect(engine.fake.session?.userId).toBeNull();
  });
});

describe('status strip and banners', () => {
  it('shows sync, connectivity and the clock warning with words, and the banners', () => {
    const engine = createFakeEngine({ online: false });
    setup(signedIn, engine);
    expect(screen.getByTestId('gate-sync-dot')).toHaveTextContent('Synced');
    expect(screen.getByTestId('gate-net-chip')).toHaveTextContent('Offline');
    act(() =>
      engine.fake.setState({
        counts: { ...engine.getState().counts, pending: 3, queued: 3 },
        clock: { trust: 'DRIFT', offsetMs: 10 * 60_000, measuredAt: 1 },
        cache: { state: 'EXPIRED', lastBootstrapAt: 1, vehiclesAt: null },
      }),
    );
    expect(screen.getByTestId('gate-sync-dot')).toHaveTextContent('Waiting to send (3)');
    expect(screen.getByTestId('gate-clock-chip')).toHaveTextContent('Clock wrong');
    const banners = screen.getByTestId('gate-banners');
    expect(banners).toHaveTextContent('Data is too old.');
    expect(banners).toHaveTextContent('Tablet clock is wrong by 10 minutes.');
  });

  it('failures do not hide what is still waiting: both chips show', () => {
    const engine = createFakeEngine();
    setup(signedIn, engine);
    act(() =>
      engine.fake.setState({
        counts: { ...engine.getState().counts, pending: 2, queued: 2, rejected: 1, failed: 1 },
      }),
    );
    expect(screen.getByTestId('gate-sync-dot')).toHaveTextContent('Failed (1)');
    expect(screen.getByTestId('gate-sync-waiting')).toHaveTextContent('Waiting to send (2)');
  });

  it('the clock is not in the server HTML (no hydration mismatch), and shows once mounted', () => {
    const session = createSessionStore();
    signedIn.forEach(e => session.dispatch(e));
    const html = renderToString(
      <GateShell engine={createFakeEngine()} session={session} boot={false}>
        <p>page</p>
      </GateShell>,
    );
    expect(html).toContain('--:--');
    setup(signedIn);
    expect(screen.getByLabelText(/^Time/)).not.toHaveTextContent('--:--');
  });

  it('polls the emergency broadcasts only once /auth/me confirmed the guard session', async () => {
    // 27.6: the safety layer polls the gate routes (broadcasts and SOS) only with the guard session
    const active = vi.spyOn(gateSafetyService, 'activeBroadcasts').mockResolvedValue([]);
    const sos = vi.spyOn(gateSafetyService, 'activeSos').mockResolvedValue([]);
    setup(signedIn);
    await act(async () => undefined);
    expect(active).not.toHaveBeenCalled();
    expect(sos).not.toHaveBeenCalled();
    act(() =>
      setMe(
        sampleMe(
          {
            session: { ...sampleMe().session, clientApp: 'GATE' },
            permissions: [PERMISSIONS.gate.sos.create],
          },
          { id: 31 },
        ),
      ),
    );
    await act(async () => undefined);
    expect(active).toHaveBeenCalled();
    expect(sos).toHaveBeenCalled();
    act(() => setMe(null));
    active.mockRestore();
    sos.mockRestore();
  });

  it('uses the high-contrast theme by default and the chosen text size', () => {
    const { container } = setup(signedIn);
    expect(container.querySelector('.gate-root')).toHaveAttribute('data-gate-theme', 'hc');
    act(() => gatePrefs.set({ theme: 'NIGHT', textSize: 'LARGE' }));
    expect(container.querySelector('.gate-root')).toHaveAttribute('data-gate-theme', 'night');
    expect(document.documentElement.style.fontSize).toBe('125%');
  });
});

describe('takeover layer', () => {
  function Trigger() {
    const { show } = useTakeover();
    return (
      <button type="button" onClick={() => show({ kind: 'DENIED', textKey: 'gate.queue.saved' })}>
        deny
      </button>
    );
  }

  it('shows a full-screen card over everything and closes it', () => {
    const session = createSessionStore();
    signedIn.forEach(e => session.dispatch(e));
    render(
      <GateShell engine={createFakeEngine()} session={session} boot={false}>
        <Trigger />
      </GateShell>,
    );
    act(() => screen.getByText('deny').click());
    const layer = screen.getByTestId('gate-takeover');
    expect(layer).toHaveAttribute('data-kind', 'DENIED');
    expect(layer).toHaveTextContent('Denied. Do not let them in.');
    act(() => screen.getByText('Close').click());
    expect(screen.queryByTestId('gate-takeover')).not.toBeInTheDocument();
  });
});
