'use client';
/**
 * Shift Login (spec 27 11.2, F02, US-27-02; BR-27-3 to 27-5): language tiles, guard tiles from
 * `GET /gate/shift/guards` (the copy saved on the tablet shows while loading), the console's own PIN keypad, the
 * first-time OTP and PIN setup, and the takeover question for `409 GUARD_ON_DUTY_ELSEWHERE`. After a lost session the
 * guard is preselected (BR-27-5). The first tap unlocks audio and asks for fullscreen (BR-27-58, BR-27-11).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { isNetworkError } from '@/lib/gate/api';
import { useGateEngine, useGateSession } from '@/lib/gate/GateProvider';
import { cachedTiles, rememberTiles } from '@/lib/gate/session/localGuards';
import { requestFullscreen, unlockGateAudio } from '@/lib/gate/session/kiosk';
import { languageOf, shiftSignIn, type LoginOutcome } from '@/lib/gate/session/login';
import { LOCALE_NAMES, setUiLocale, UI_LOCALES, useT, type MessageKey } from '@/lib/i18n';
import { gateShiftService } from '@/services/gate/shift.service';
import type { GuardTile } from '@/types/gate';
import { AuthDialog } from './AuthDialog';
import { loginFailureText } from './failureText';
import { FirstTimeSetup } from './FirstTimeSetup';
import { GuardTileButton } from './GuardTiles';
import { PinPad } from './Keypad';

type Load = 'loading' | 'cached' | 'live' | 'offline' | 'error';
type Step =
  | { kind: 'guards' }
  | { kind: 'pin'; tile: GuardTile; takeOver: boolean }
  | { kind: 'takeover'; tile: GuardTile }
  | { kind: 'setup'; tile: GuardTile };

export function ShiftLoginScreen() {
  const { t, locale } = useT();
  const engine = useGateEngine();
  const { preselectUserId, dispatch } = useGateSession();
  const [tiles, setTiles] = useState<GuardTile[]>([]);
  const [load, setLoad] = useState<Load>('loading');
  const [step, setStep] = useState<Step>({ kind: 'guards' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const gestured = useRef(false);
  const preselected = useRef(false);

  const fetchTiles = useCallback(async () => {
    const db = await engine.db().catch(() => null);
    const saved = db ? await cachedTiles(db).catch(() => []) : [];
    const fromEngine = await engine
      .getCache()
      .guards()
      .catch(() => []);
    const first = fromEngine.length ? fromEngine : saved;
    if (first.length) {
      setTiles(first);
      setLoad('cached');
    }
    try {
      const live = await gateShiftService.guards();
      setTiles(live);
      setLoad('live');
      if (db) void rememberTiles(db, live).catch(() => undefined);
    } catch (e) {
      setLoad(isNetworkError(e) ? 'offline' : 'error');
    }
  }, [engine]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the tiles once on mount
    void fetchTiles();
  }, [fetchTiles]);

  // BR-27-5: after a lost session the same guard goes straight to the PIN
  useEffect(() => {
    if (preselected.current || preselectUserId === null) return;
    const tile = tiles.find(x => x.userId === preselectUserId);
    if (!tile) return;
    preselected.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time jump once the tiles are known
    setStep(tile.hasPin ? { kind: 'pin', tile, takeOver: false } : { kind: 'setup', tile });
  }, [tiles, preselectUserId]);

  const firstGesture = () => {
    if (gestured.current) return;
    gestured.current = true;
    unlockGateAudio();
    void requestFullscreen();
  };

  const pick = (tile: GuardTile) => {
    setMessage(null);
    setStep(tile.hasPin ? { kind: 'pin', tile, takeOver: false } : { kind: 'setup', tile });
  };

  const handle = (tile: GuardTile, outcome: LoginOutcome) => {
    if (outcome.ok) {
      dispatch({
        type: 'SIGNED_IN',
        guard: { userId: outcome.result.me.id, name: outcome.result.me.name },
      });
      return;
    }
    const f = outcome.failure;
    if (f.kind === 'TAKEOVER') return setStep({ kind: 'takeover', tile });
    if (f.kind === 'NEED_OTP') return setStep({ kind: 'setup', tile });
    if (f.kind === 'REVOKED' || f.kind === 'NOT_PAIRED') return; // the shell moves on the signal
    setMessage(loginFailureText(f, t, Date.now()));
    setRound(r => r + 1);
  };

  const submitPin = async (tile: GuardTile, takeOver: boolean, typed: string) => {
    let pin = typed;
    setBusy(true);
    setMessage(null);
    try {
      const outcome = await shiftSignIn(engine, {
        userId: tile.userId,
        pin,
        language: languageOf(locale),
        takeOver,
      });
      pin = '';
      handle(tile, outcome);
    } finally {
      pin = '';
      setBusy(false);
    }
  };

  const loadNote: Partial<Record<Load, { key: MessageKey; tone: string }>> = {
    loading: { key: 'gate.login.loading', tone: 'g-tone-muted' },
    cached: { key: 'gate.login.cached', tone: 'g-tone-muted' },
    offline: { key: 'gate.login.offline', tone: 'g-tone-red' },
    error: { key: 'gate.login.loadError', tone: 'g-tone-red' },
  };
  const note = loadNote[load];

  return (
    <main
      data-testid="gate-shift-login"
      onPointerDownCapture={firstGesture}
      className="mx-auto flex max-w-5xl flex-col gap-5 p-4 sm:p-6"
    >
      <section aria-labelledby="gate-login-lang">
        <h2 id="gate-login-lang" className="text-[1.25rem] font-bold">
          {t('gate.login.language')}
        </h2>
        <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {UI_LOCALES.map(l => (
            <button
              key={l}
              type="button"
              lang={l}
              aria-pressed={l === locale}
              onClick={() => void setUiLocale(l)}
              className={`g-btn min-h-[4rem] text-[1.25rem] ${l === locale ? 'g-btn-primary' : ''}`}
            >
              {l === locale && <span aria-hidden>✓ </span>}
              {LOCALE_NAMES[l]}
            </button>
          ))}
        </div>
      </section>

      {step.kind === 'guards' && (
        <section aria-labelledby="gate-login-guards">
          <h1 id="gate-login-guards" className="text-[1.75rem] font-bold">
            {t('gate.login.guards')}
          </h1>
          {note && (
            <p
              role="status"
              data-testid="gate-login-load"
              className={`mt-2 rounded-xl p-3 font-semibold ${note.tone}`}
            >
              {t(note.key)}
              {(load === 'offline' || load === 'error') && (
                <button type="button" className="g-btn ml-3" onClick={() => void fetchTiles()}>
                  {t('gate.login.retry')}
                </button>
              )}
            </p>
          )}
          {load === 'live' && tiles.length === 0 && (
            <p className="g-tone-muted mt-2 rounded-xl p-3">{t('gate.login.empty')}</p>
          )}
          <div className="g-grid mt-3">
            {tiles.map(tile => (
              <GuardTileButton
                key={tile.userId}
                tile={tile}
                onPick={pick}
                disabled={tile.pinLocked}
                status={
                  tile.pinLocked ? (
                    <span className="g-chip g-chip-wrap g-tone-red">⊘ {t('gate.login.pinLocked')}</span>
                  ) : !tile.hasPin ? (
                    <span className="g-chip g-chip-wrap g-tone-blue">i {t('gate.login.firstTime')}</span>
                  ) : tile.rosteredNow ? (
                    <span className="g-chip g-chip-wrap g-tone-ok">✓ {t('gate.login.rostered')}</span>
                  ) : null
                }
              />
            ))}
          </div>
        </section>
      )}

      {step.kind === 'pin' && (
        <section data-testid="gate-login-pin" className="mx-auto flex w-full max-w-md flex-col gap-3">
          <h1 className="text-center text-[1.5rem] font-bold">
            {step.takeOver
              ? t('gate.login.takeover.pin')
              : t('gate.login.enterPin', { name: step.tile.name })}
          </h1>
          <PinPad
            resetKey={round}
            disabled={busy}
            onComplete={pin => void submitPin(step.tile, step.takeOver, pin)}
          />
          <p aria-live="polite" className="min-h-[1.75rem] text-center font-semibold">
            {busy && t('gate.login.checking')}
          </p>
          {message && (
            <p
              role="alert"
              data-testid="gate-login-error"
              className="g-tone-red rounded-xl p-3 text-center font-semibold"
            >
              ! {message}
            </p>
          )}
          <button
            type="button"
            className="g-btn"
            disabled={busy}
            onClick={() => {
              setMessage(null);
              setStep({ kind: 'guards' });
            }}
          >
            {t('gate.login.changeGuard')}
          </button>
        </section>
      )}

      {step.kind === 'setup' && (
        <FirstTimeSetup
          tile={step.tile}
          language={languageOf(locale)}
          onLoggedIn={o => handle(step.tile, o)}
          onCancel={() => setStep({ kind: 'guards' })}
        />
      )}

      {step.kind === 'takeover' && (
        <AuthDialog
          title={t('gate.login.takeover.title')}
          testId="gate-takeover-ask"
          onCancel={() => setStep({ kind: 'guards' })}
        >
          <p className="text-[1.125rem]">{t('gate.login.takeover.text')}</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <button type="button" className="g-btn" onClick={() => setStep({ kind: 'guards' })}>
              {t('gate.auth.cancel')}
            </button>
            <button
              type="button"
              className="g-btn g-btn-primary"
              onClick={() => setStep({ kind: 'pin', tile: step.tile, takeOver: true })}
            >
              {t('gate.login.takeover.confirm')}
            </button>
          </div>
        </AuthDialog>
      )}
    </main>
  );
}
