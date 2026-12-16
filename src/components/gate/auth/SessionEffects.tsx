'use client';
/**
 * Always mounted by the shell (every phase). Renders only the Kiosk Help card when it is needed.
 * - Idle lock (BR-27-8): `console.idleLockSeconds` without activity while UNLOCKED → `LOCK`.
 * - Wake lock (BR-27-12): held while a guard is signed in (also on the Lock screen), re-requested on visibility.
 * - Kiosk (BR-27-11): Back is trapped; fullscreen is asked on the first tap and again after any exit; when
 *   `console.requireFullscreen` is on and the app is neither installed nor fullscreen, the Kiosk Help card covers the
 *   console except the SOS tile.
 * - `401 REAUTH_REQUIRED` (BR-27-5): a PIN dialog that logs the same guard in again on this device.
 * - Offline shift change (BR-27-7): when the stored shift end settles, logout and Shift Login; after a reload the
 *   pending handover is rebuilt from the stored `SHIFT_END` outbox item.
 * - Across reloads (`session/persist.ts`): the Lock screen comes back while a guard session exists (the 15-minute
 *   local PIN lockout lives in the `guards` row), and the language comes back per guard (BR-27-55).
 */
import { useEffect, useState } from 'react';
import { gateSignals } from '@/lib/gate/api';
import { useGate, useTakeover } from '@/lib/gate/GateProvider';
import { restoreOfflineHandover, watchOfflineHandover } from '@/lib/gate/session/handover';
import { createIdleTimer, idleLockMs } from '@/lib/gate/session/idle';
import {
  isFullscreen,
  isInstalledApp,
  needsKioskHelp,
  requestFullscreen,
  trapBackButton,
} from '@/lib/gate/session/kiosk';
import { languageOf, shiftSignIn } from '@/lib/gate/session/login';
import { persistSession } from '@/lib/gate/session/persist';
import { holdWakeLock } from '@/lib/gate/session/wakeLock';
import { useT } from '@/lib/i18n';
import { CONSOLE_DEFAULTS } from '@/types/gate';
import { loginFailureText } from './failureText';
import { KioskChecklist } from './KioskChecklist';
import { PinPad } from './Keypad';
import { SosQuickButton } from './SosQuickButton';

interface ConsoleSettings {
  idleLockSeconds: number;
  requireFullscreen: boolean;
}

/** `console.*` settings from the cached config, re-read after every bootstrap. */
function useConsoleSettings(): ConsoleSettings {
  const { engine } = useGate();
  const [s, setS] = useState<ConsoleSettings>({
    idleLockSeconds: CONSOLE_DEFAULTS.idleLockSeconds,
    requireFullscreen: CONSOLE_DEFAULTS.requireFullscreen,
  });
  useEffect(() => {
    let live = true;
    const read = () =>
      void engine
        .getCache()
        .config()
        .then(c => {
          if (live && c)
            setS({
              idleLockSeconds: c.settings.idleLockSeconds,
              requireFullscreen: c.settings.requireFullscreen,
            });
        })
        .catch(() => undefined);
    read();
    const off = engine.on('cacheUpdated', read);
    return () => {
      live = false;
      off();
    };
  }, [engine]);
  return s;
}

function ReauthCard({ userId, onDone }: { userId: number; onDone: () => void }) {
  const { t, locale } = useT();
  const { engine } = useGate();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const submit = async (typed: string) => {
    let pin = typed;
    setBusy(true);
    try {
      const r = await shiftSignIn(engine, { userId, pin, language: languageOf(locale) });
      pin = '';
      if (r.ok) onDone();
      else {
        setMessage(loginFailureText(r.failure, t, Date.now()));
        setRound(x => x + 1);
      }
    } finally {
      pin = '';
      setBusy(false);
    }
  };
  return (
    <div data-testid="gate-reauth" className="mx-auto flex w-full max-w-md flex-col gap-3">
      <h2 className="text-center text-[1.5rem] font-bold">{t('gate.auth.reauth.title')}</h2>
      <PinPad resetKey={round} disabled={busy} onComplete={p => void submit(p)} />
      {message && (
        <p role="alert" className="g-tone-red rounded-xl p-3 text-center font-semibold">
          ! {message}
        </p>
      )}
    </div>
  );
}

export function SessionEffects() {
  const { t } = useT();
  const { engine, session, sessionStore } = useGate();
  const takeover = useTakeover();
  const settings = useConsoleSettings();
  const phase = session.phase;
  const signedIn = phase === 'UNLOCKED' || phase === 'LOCKED';
  const [installed, setInstalled] = useState(true);
  const [fullscreen, setFullscreen] = useState(true);

  // across reloads and guard changes: the Lock screen (BR-27-8) and the language per guard (BR-27-55)
  useEffect(() => persistSession(engine, sessionStore), [engine, sessionStore]);

  // idle lock
  useEffect(() => {
    if (phase !== 'UNLOCKED') return;
    const timer = createIdleTimer({
      timeoutMs: idleLockMs(settings.idleLockSeconds),
      onIdle: () => sessionStore.dispatch({ type: 'LOCK' }),
    });
    return () => timer.stop();
  }, [phase, settings.idleLockSeconds, sessionStore]);

  // wake lock for the whole shift
  useEffect(() => {
    if (!signedIn) return;
    const lock = holdWakeLock();
    return () => lock.release();
  }, [signedIn]);

  // Back trap and fullscreen on the first tap after launch / after any exit
  useEffect(() => {
    const offBack = trapBackButton();
    const read = () => {
      setInstalled(isInstalledApp());
      setFullscreen(isFullscreen());
    };
    read();
    const onTap = () => {
      if (!isInstalledApp() && !isFullscreen()) void requestFullscreen().then(read);
    };
    document.addEventListener('fullscreenchange', read);
    document.addEventListener('pointerdown', onTap, true);
    return () => {
      offBack();
      document.removeEventListener('fullscreenchange', read);
      document.removeEventListener('pointerdown', onTap, true);
    };
  }, []);

  // 401 REAUTH_REQUIRED → PIN dialog for the session guard
  useEffect(
    () =>
      gateSignals.on(signal => {
        const guard = sessionStore.get().guard;
        if (signal !== 'reauthRequired' || !guard) return;
        takeover.show({
          kind: 'CUSTOM',
          titleKey: 'gate.auth.reauth.title',
          render: close => <ReauthCard userId={guard.userId} onDone={close} />,
        });
      }),
    [sessionStore, takeover],
  );

  // offline shift change completion
  useEffect(() => watchOfflineHandover(engine, sessionStore), [engine, sessionStore]);

  // offline shift change survives a reload: rebuild it from the stored SHIFT_END once the session guard is known
  const guardId = session.guard?.userId ?? null;
  useEffect(() => {
    if (guardId !== null) void restoreOfflineHandover(engine, sessionStore);
  }, [engine, sessionStore, guardId]);

  const kiosk =
    signedIn && needsKioskHelp({ requireFullscreen: settings.requireFullscreen, installed, fullscreen });
  if (!kiosk) return null;
  return (
    <div
      data-testid="gate-kiosk-help"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gate-kiosk-title"
      className="fixed inset-0 z-[60] overflow-y-auto bg-[var(--g-bg)] p-4 sm:p-6"
    >
      <div className="mx-auto grid max-w-5xl gap-5 md:grid-cols-[1fr_minmax(0,18rem)]">
        <section className="rounded-3xl border-[length:var(--g-border-w)] border-[var(--g-line)] bg-[var(--g-surface)] p-5">
          <h1 id="gate-kiosk-title" className="text-[1.75rem] font-bold">
            i {t('gate.takeover.kiosk')}
          </h1>
          <p className="mt-2 text-[1.125rem]">{t('gate.kiosk.help.text')}</p>
          <button
            type="button"
            className="g-btn g-btn-primary mt-4 w-full text-[1.25rem]"
            onClick={() =>
              void requestFullscreen().then(() => {
                setInstalled(isInstalledApp());
                setFullscreen(isFullscreen());
              })
            }
          >
            {t('gate.kiosk.fullscreen.button')}
          </button>
          <KioskChecklist permissions={false} />
        </section>
        <aside>
          <SosQuickButton className="min-h-[10rem] w-full" />
        </aside>
      </div>
    </div>
  );
}
