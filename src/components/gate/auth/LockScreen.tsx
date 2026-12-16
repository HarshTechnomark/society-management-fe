'use client';
/**
 * Lock screen (spec 27 BR-27-8, US-27-11), shown over the still-mounted console. The status strip above it keeps the
 * sync dot, connectivity, clock and battery visible; this card adds a large clock, the SOS tile and the PIN keypad.
 * The acting guard's PIN is checked against the local verifier, so unlocking works offline. Five wrong PINs lock it
 * for 15 minutes; then (or without a usable verifier) the guard may sign in online instead.
 *
 * After an offline shift end (BR-27-7) the card shows the guard tiles instead: the incoming guard taps their tile and
 * types their PIN (local verifier only) and the console runs as that guard (`LOCAL_ACTOR`).
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useCorrectedNow } from '@/lib/gate/device';
import { useEngineState, useGateEngine, useGateSession } from '@/lib/gate/GateProvider';
import { offlineHandover } from '@/lib/gate/session/handover';
import { cachedTiles, localStatuses, type LocalPinStatus } from '@/lib/gate/session/localGuards';
import { languageOf, minutesLeft } from '@/lib/gate/session/login';
import { reliefPinCheck, unlockWithPin, type UnlockResult } from '@/lib/gate/session/unlock';
import { useT } from '@/lib/i18n';
import type { GuardTile } from '@/types/gate';
import { loginFailureText } from './failureText';
import { GuardTileButton } from './GuardTiles';
import { PinPad } from './Keypad';
import { SosQuickButton } from './SosQuickButton';

function BigClock({ timezone }: { timezone: string }) {
  const now = useCorrectedNow(15_000);
  const text = new Intl.DateTimeFormat('en-IN', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    numberingSystem: 'latn',
  }).format(new Date(now));
  return (
    <p data-testid="gate-lock-clock" className="text-center text-[4rem] font-black leading-none tabular-nums">
      {text}
    </p>
  );
}

export function LockScreen() {
  const { t, locale } = useT();
  const engine = useGateEngine();
  const state = useEngineState();
  const session = useGateSession();
  const handover = useSyncExternalStore(offlineHandover.subscribe, offlineHandover.get, () => null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [offerOnline, setOfferOnline] = useState(false);
  const [round, setRound] = useState(0);
  const [relief, setRelief] = useState<GuardTile | null>(null);
  const [tiles, setTiles] = useState<GuardTile[]>([]);
  const [statuses, setStatuses] = useState<Map<number, LocalPinStatus>>(new Map());
  const online = state.connectivity === 'ONLINE' || state.connectivity === 'DEGRADED';
  const reliefMode = !!handover && !session.localActor;
  const acting = session.acting;

  useEffect(() => {
    if (!reliefMode) return;
    let live = true;
    void (async () => {
      const db = await engine.db();
      const [list, st] = await Promise.all([cachedTiles(db), localStatuses(db, Date.now())]);
      if (!live) return;
      setTiles(list.filter(x => x.userId !== handover?.outgoing.userId));
      setStatuses(st);
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [engine, reliefMode, handover]);

  // a lockout from before a reload (5 wrong PINs, `guards` row) is shown at once, with the online way out
  const actingUserId = acting?.userId ?? null;
  useEffect(() => {
    if (reliefMode || actingUserId === null) return;
    let live = true;
    void (async () => {
      const row = await (await engine.db()).get('guards', actingUserId);
      const now = Date.now();
      if (!live || !row?.lockedUntil || now >= row.lockedUntil) return;
      setMessage(t('gate.login.locked', { minutes: minutesLeft(row.lockedUntil, now) }));
      setOfferOnline(true);
    })().catch(() => undefined);
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per guard; `t` changes with the language only
  }, [engine, reliefMode, actingUserId]);

  const show = (r: UnlockResult) => {
    if (r.ok) return;
    const now = Date.now();
    if (r.reason === 'WRONG') setMessage(t('gate.login.wrongPin', { count: r.attemptsLeft }));
    else if (r.reason === 'LOCKED') {
      setMessage(t('gate.login.locked', { minutes: minutesLeft(r.lockedUntil, now) }));
      setOfferOnline(true);
    } else if (r.reason === 'SERVER') setMessage(loginFailureText(r.failure, t, now));
    else {
      setMessage(t('gate.lockScreen.noVerifier'));
      setOfferOnline(true);
    }
    setRound(x => x + 1);
  };

  const unlock = async (typed: string) => {
    if (!acting) return;
    let pin = typed;
    setBusy(true);
    setMessage(null);
    try {
      const r = await unlockWithPin(engine, {
        userId: acting.userId,
        pin,
        online,
        language: languageOf(locale),
        now: Date.now(),
      });
      pin = '';
      if (r.ok) session.dispatch({ type: 'UNLOCK' });
      else show(r);
    } finally {
      pin = '';
      setBusy(false);
    }
  };

  const reliefUnlock = async (tile: GuardTile, typed: string) => {
    let pin = typed;
    setBusy(true);
    setMessage(null);
    try {
      const r = await reliefPinCheck(engine, { userId: tile.userId, pin, now: Date.now() });
      pin = '';
      if (r.ok) session.dispatch({ type: 'LOCAL_ACTOR', actor: { userId: tile.userId, name: tile.name } });
      else show(r);
    } finally {
      pin = '';
      setBusy(false);
    }
  };

  const signInOnline = () =>
    session.dispatch({ type: 'SIGNED_OUT', preselectUserId: acting?.userId ?? null });

  return (
    <main
      data-testid="gate-lock"
      aria-label={t('gate.lockScreen.label')}
      className="mx-auto grid max-w-5xl gap-5 p-4 sm:p-6 md:grid-cols-[1fr_minmax(0,22rem)]"
    >
      <section className="flex flex-col gap-4">
        <BigClock timezone={session.device?.timezone ?? 'Asia/Kolkata'} />
        {reliefMode ? (
          <>
            <div className="g-tone-blue rounded-2xl p-4" role="status">
              <h1 className="text-[1.5rem] font-bold">✓ {t('gate.lockScreen.handover.title')}</h1>
              <p className="text-[1.125rem]">{t('gate.lockScreen.handover.text')}</p>
            </div>
            {relief ? (
              <div className="flex flex-col gap-3">
                <h2 className="text-center text-[1.5rem] font-bold">
                  {t('gate.lockScreen.handover.enterPin', { name: relief.name })}
                </h2>
                <PinPad resetKey={round} disabled={busy} onComplete={p => void reliefUnlock(relief, p)} />
                <button type="button" className="g-btn" disabled={busy} onClick={() => setRelief(null)}>
                  {t('gate.login.changeGuard')}
                </button>
              </div>
            ) : (
              <div className="g-grid">
                {tiles.length === 0 && (
                  <p className="g-tone-muted rounded-xl p-3">{t('gate.lockScreen.handover.none')}</p>
                )}
                {tiles.map(tile => {
                  const ready = statuses.get(tile.userId) === 'READY';
                  return (
                    <GuardTileButton
                      key={tile.userId}
                      tile={tile}
                      disabled={!ready}
                      onPick={x => {
                        setMessage(null);
                        setRelief(x);
                      }}
                      status={
                        ready ? null : (
                          <span className="g-chip g-tone-muted">
                            ○ {t('gate.lockScreen.handover.needInternet')}
                          </span>
                        )
                      }
                    />
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <div className="mx-auto flex w-full max-w-md flex-col gap-3">
            <h1 className="text-center text-[1.5rem] font-bold">
              {acting ? t('gate.lockScreen.who', { name: acting.name }) : t('gate.lock.title')}
            </h1>
            <p className="text-center text-[1.125rem]">{t('gate.lockScreen.enterPin')}</p>
            <PinPad resetKey={round} disabled={busy || !acting} onComplete={p => void unlock(p)} />
          </div>
        )}
        <p aria-live="polite" className="min-h-[1.75rem] text-center font-semibold">
          {busy && t('gate.login.checking')}
        </p>
        {message && (
          <p
            role="alert"
            data-testid="gate-lock-error"
            className="g-tone-red rounded-xl p-3 text-center font-semibold"
          >
            ! {message}
          </p>
        )}
        {offerOnline && !reliefMode && (
          <button type="button" className="g-btn" onClick={signInOnline}>
            {t('gate.lockScreen.signInOnline')}
          </button>
        )}
      </section>
      <aside className="flex flex-col">
        <SosQuickButton className="min-h-[10rem] w-full" />
      </aside>
    </main>
  );
}
