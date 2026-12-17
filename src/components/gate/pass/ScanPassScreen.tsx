'use client';
/**
 * Scan Pass (spec 27 11.2, BR-27-47): camera QR (`BarcodeDetector`, lazy loaded) or the 6-digit code keypad.
 * Online the server checks the pass (`POST /gate/passes/verify`); offline, or when the server cannot be reached, the
 * tablet checks it against the cached passes (Ed25519 for QR, salted hash for codes). The pass card shows the
 * details; Admit records `PASS_ADMIT` through the engine (outbox first) and, when it is queued, marks the pass used on
 * this tablet. Offline checks are locked unless the cache is FRESH (BR-27-14).
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ComponentType } from 'react';
import { useGateNavigate } from '@/lib/gate/navigation';
import { useEngineState, useGateEngine, useTakeover, useGateSession } from '@/lib/gate/GateProvider';
import { actorOptions } from '@/lib/gate/session/handover';
import { gateClock } from '@/lib/gate/clock';
import { useCorrectedNow } from '@/lib/gate/device';
import type { CachedPass } from '@/lib/gate/engine.types';
import { gatePassesService } from '@/services/gate/visitors.service';
import type { GuestParking, PassAdmitBody, PassVerifyResult, VisitorType } from '@/types/gate';
import { PERMISSIONS } from '@/constants/permissions';
import { useT, type MessageKey } from '@/lib/i18n';
import {
  useConsoleConfig,
  useDeviceFacts,
  useFeature,
  useGatePermission,
  useOnline,
  useVisitorSettings,
} from '../home/hooks';
import { BlacklistHitCard } from '../visitors/BlacklistHit';
import { codeKey, failureOf } from '../visitors/errorText';
import { Keypad } from '../visitors/Keypad';
import { normaliseVehicle } from '../visitors/normalise';
import { checkPassOffline, codeLockLeft, type PassInput } from './passCheck';
import { qrScanSupported, type ScannerProps } from './QrScanner';
import { zonedDate } from './zoned';
import { GuestParkingPicker, guestParkingOf } from '../daily/GuestParkingPicker';
import { HomeButton } from '../shell/GateLink';

const LazyScanner = lazy(() => import('./QrScanner'));

/** Wrong codes typed on this tablet (BR-17-33 limit, kept for the browser session). */
const codeFailures: number[] = [];
export const resetCodeFailures = () => void (codeFailures.length = 0);

const TOKEN_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
/** The pass token of a scanned text (the QR may hold the token or a link ending in it). */
export function tokenOf(text: string): string | null {
  const raw = text.trim();
  const last =
    raw
      .split(/[/?#=]/)
      .filter(Boolean)
      .pop() ?? '';
  if (TOKEN_RE.test(raw)) return raw;
  return TOKEN_RE.test(last) ? last : null;
}

interface PassCard {
  input: PassInput;
  passId: number;
  visitorName: string;
  visitorType: VisitorType;
  unitLabel: string | null;
  hostName: string | null;
  guestCount: number;
  entriesUsed: number;
  maxEntries: number | null;
  noteForGuard: string | null;
  validUntil: string | null;
  endDate: string | null;
  offline: boolean;
  watch: string | null;
}

export function ScanPassScreen({
  Scanner = LazyScanner,
  scanSupported,
}: {
  /** The camera scanner (tests pass a fake one). */
  Scanner?: ComponentType<ScannerProps>;
  scanSupported?: boolean;
}) {
  const { t } = useT();
  const go = useGateNavigate();
  const engine = useGateEngine();
  const takeover = useTakeover();
  const state = useEngineState();
  const online = useOnline();
  const device = useDeviceFacts();
  const settings = useVisitorSettings();
  const config = useConsoleConfig();
  const actor = actorOptions(useGateSession());
  const canAdmit = useGatePermission(PERMISSIONS.gate.visitors.create);
  const now = useCorrectedNow(5000);
  const [canScan, setCanScan] = useState(scanSupported ?? false);
  const [scanning, setScanning] = useState(false);
  const [code, setCode] = useState('');
  const [card, setCard] = useState<PassCard | null>(null);
  const [guests, setGuests] = useState(1);
  const [vehicle, setVehicle] = useState('');
  const [parking, setParking] = useState<GuestParking | null>(null);
  const parkingFeature = useFeature('guestParking');
  const [error, setError] = useState<{ key: MessageKey; requestId?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [, setFailTick] = useState(0);

  useEffect(() => {
    if (scanSupported === undefined) void Promise.resolve().then(() => setCanScan(qrScanSupported()));
  }, [scanSupported]);

  const fresh = state.cache.state === 'FRESH';
  // `now` ticks every 5 s; never read the lock from before the last wrong code
  const lockLeft = codeLockLeft(codeFailures, Math.max(now, codeFailures.at(-1) ?? 0));
  const tz = device?.timezone ?? 'Asia/Kolkata';
  const supervisor = config?.settings.emergencyContacts[0] ?? null;

  const reset = () => {
    setCard(null);
    setCode('');
    setVehicle('');
    setParking(null);
    setGuests(1);
    setError(null);
  };

  const wrongCode = (input: PassInput) => {
    if ('code' in input) {
      codeFailures.push(gateClock.now());
      setFailTick(n => n + 1);
    }
  };

  const showBlacklist = useCallback(
    (reason: string) =>
      takeover.show({
        kind: 'BLACKLIST',
        assertive: true,
        render: close => (
          <BlacklistHitCard
            hit={{ reason, personName: null, mobileLast4: null, vehicleNumber: null }}
            supervisor={supervisor}
            onDeny={() => {
              close();
              reset();
            }}
          />
        ),
      }),
    [takeover, supervisor],
  );

  const fromServer = (input: PassInput, v: PassVerifyResult): PassCard => ({
    input,
    passId: v.passId,
    visitorName: v.visitorName,
    visitorType: v.visitorType,
    unitLabel: v.unitLabel,
    hostName: v.hostName,
    guestCount: v.guestCount,
    entriesUsed: v.entriesUsed,
    maxEntries: v.maxEntries,
    noteForGuard: v.noteForGuard,
    validUntil: v.validUntil,
    endDate: v.endDate,
    offline: false,
    watch: v.blacklist?.action === 'WATCH' ? v.blacklist.reason : null,
  });

  const fromCache = async (input: PassInput, p: CachedPass): Promise<PassCard> => {
    const units = await engine
      .getCache()
      .units()
      .catch(() => []);
    return {
      input,
      passId: p.id,
      visitorName: p.visitorName,
      visitorType: p.visitorType,
      unitLabel: units.find(u => u.id === p.unitId)?.label ?? null,
      hostName: null,
      guestCount: p.guestCount,
      entriesUsed: p.entriesUsed + p.entriesUsedLocal,
      maxEntries: p.maxEntries,
      noteForGuard: null,
      validUntil: p.validUntil,
      endDate: p.endDate,
      offline: true,
      watch: null,
    };
  };

  const checkOffline = async (input: PassInput) => {
    if (!fresh) return setError({ key: 'gate.pass.err.locked' });
    const cache = engine.getCache();
    const [passes, revoked, revokedPasses] = await Promise.all([
      cache.passes(),
      cache.revokedPassIds(),
      cache.revokedPasses?.().catch(() => []) ?? [],
    ]);
    const r = await checkPassOffline(input, {
      passes,
      revokedPassIds: revoked,
      revokedPasses,
      societyId: device?.societyId ?? 0,
      offlineSalt: device?.offlineSalt ?? null,
      passPublicKey: device?.passPublicKey ?? null,
      now: gateClock.now(),
      timezone: tz,
      graceMinutes: settings?.passGraceMinutes ?? 0,
    });
    if (r.ok) {
      setGuests(1);
      return setCard(await fromCache(input, r.pass));
    }
    if (r.code === 'PASS_INVALID') wrongCode(input);
    setError({ key: codeKey(r.code) });
  };

  const check = async (input: PassInput) => {
    setError(null);
    setBusy(true);
    try {
      if (online) {
        try {
          const v = await gatePassesService.verify(input);
          if (v.blacklist?.action === 'BLOCK') return showBlacklist(v.blacklist.reason);
          setGuests(1);
          return setCard(fromServer(input, v));
        } catch (e) {
          const f = failureOf(e);
          if (f.code !== 'OFFLINE') {
            if (f.code === 'PASS_INVALID') wrongCode(input);
            return setError({
              key: f.code === 'RATE_LIMITED' ? 'gate.pass.err.codeLocked' : codeKey(f.code),
              requestId: f.requestId,
            });
          }
        }
      }
      await checkOffline(input);
    } finally {
      setBusy(false);
    }
  };

  const onScan = useCallback(
    (text: string) => {
      setScanning(false);
      const token = tokenOf(text);
      if (!token) return setError({ key: 'gate.pass.err.unreadable' });
      void check({ qrToken: token });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- check reads the latest state on each call
    [online, fresh, device, settings],
  );
  const onScanError = useCallback((c: 'CAMERA_DENIED' | 'SCAN_UNREADABLE') => {
    setScanning(false);
    setCanScan(c !== 'CAMERA_DENIED');
    setError({ key: codeKey(c) });
  }, []);

  const admit = async () => {
    if (!card) return;
    const v = normaliseVehicle(vehicle);
    if (vehicle && !v) return setError({ key: 'gate.visitor.err.vehicle' });
    setBusy(true);
    setError(null);
    try {
      const body: PassAdmitBody = {
        clientEventId: '',
        ...card.input,
        ...(guests !== card.guestCount ? { guestCount: guests } : {}),
        ...(v ? { vehicleNumber: v } : {}),
        ...(v && parkingFeature !== false ? guestParkingOf(parking) : {}),
      };
      const r = await engine.recordEvent('PASS_ADMIT', body, actor);
      if (r.status === 'REJECTED') {
        const f = failureOf(r.error);
        if (f.code === 'VISITOR_BLACKLISTED') return showBlacklist(t('gate.blacklist.serverReason'));
        return setError({ key: codeKey(f.code), requestId: f.requestId });
      }
      const queued = r.status === 'PENDING' || r.status === 'HELD';
      if (queued) await engine.getCache().markPassUsed(card.passId, zonedDate(gateClock.now(), tz));
      reset();
      takeover.show({
        kind: 'APPROVED',
        ...(queued ? { textKey: 'gate.queue.saved' as MessageKey } : {}),
        onClose: () => void go('/gate'),
      });
    } catch (e) {
      const f = failureOf(e);
      setError({ key: codeKey(f.code), requestId: f.requestId });
    } finally {
      setBusy(false);
    }
  };

  const validText = useMemo(() => {
    if (!card) return null;
    const until = card.validUntil ? Date.parse(card.validUntil) : null;
    if (until)
      return new Intl.DateTimeFormat('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: tz,
        numberingSystem: 'latn',
      }).format(until);
    return card.endDate;
  }, [card, tz]);

  if (!canAdmit)
    return (
      <main className="p-6" data-testid="gate-scan-pass">
        <p role="alert">{t('gate.visitor.err.permission')}</p>
      </main>
    );

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-5 p-4 md:p-6" data-testid="gate-scan-pass">
      <div className="flex items-center gap-3">
        <HomeButton />
        <h1 className="text-[1.75rem] font-bold">{t('gate.pass.title')}</h1>
        {!online && <span className="g-chip g-tone-amber">⚠ {t('gate.pass.offlineCheck')}</span>}
      </div>

      {error && (
        <div role="alert" className="g-tone-red rounded-2xl p-4" data-testid="gate-pass-error">
          <p className="text-[1.25rem] font-semibold">{t(error.key)}</p>
          {error.requestId && (
            <p className="text-[0.875rem]">{t('gate.error.requestId', { id: error.requestId })}</p>
          )}
        </div>
      )}

      {card ? (
        <section
          className="flex flex-col gap-3 rounded-3xl border-[length:var(--g-border-w)] border-[var(--g-line)] bg-[var(--g-surface)] p-6"
          data-testid="gate-pass-card"
          aria-live="polite"
        >
          <p className="g-chip g-tone-ok self-start">✓ {t('gate.pass.valid')}</p>
          <p className="text-[2rem] font-bold">{card.visitorName}</p>
          <p className="text-[1.25rem]">
            {t(`gate.visitor.type.${card.visitorType}` as MessageKey)} ·{' '}
            {card.unitLabel ?? t('gate.visitor.dest.office')}
          </p>
          {card.hostName && <p>{t('gate.pass.host', { name: card.hostName })}</p>}
          <p>
            {card.maxEntries
              ? t('gate.pass.entries', { used: card.entriesUsed, max: card.maxEntries })
              : t('gate.pass.recurring')}
            {validText && ` · ${t('gate.pass.validUntil', { date: validText })}`}
          </p>
          {card.noteForGuard && <p className="g-tone-blue rounded-xl p-3">ⓘ {card.noteForGuard}</p>}
          {card.watch && (
            <p role="alert" className="g-tone-amber rounded-xl p-3 font-semibold">
              ⚠ {t('gate.blacklist.watchTitle')} {t('gate.blacklist.reason', { reason: card.watch })}
            </p>
          )}
          {card.offline && <p className="text-[var(--g-muted)]">{t('gate.pass.checkedOffline')}</p>}
          <div
            className="flex flex-wrap items-center gap-3"
            role="group"
            aria-label={t('gate.visitor.guests')}
          >
            <span className="font-semibold">{t('gate.visitor.guests')}</span>
            <button
              type="button"
              className="g-btn text-[1.5rem]"
              aria-label={t('gate.visitor.guestsLess')}
              disabled={guests <= 1}
              onClick={() => setGuests(g => Math.max(1, g - 1))}
            >
              −
            </button>
            <output className="min-w-[3rem] text-center text-[1.5rem] font-bold">{guests}</output>
            <button
              type="button"
              className="g-btn text-[1.5rem]"
              aria-label={t('gate.visitor.guestsMore')}
              disabled={guests >= card.guestCount}
              onClick={() => setGuests(g => Math.min(card.guestCount, g + 1))}
            >
              +
            </button>
          </div>
          <label className="flex max-w-md flex-col gap-2">
            <span className="font-semibold">
              {t('gate.visitor.vehicle')} {t('gate.visitor.optional')}
            </span>
            <input
              value={vehicle}
              maxLength={20}
              autoCapitalize="characters"
              onChange={e => setVehicle(e.target.value.toUpperCase())}
              className="g-btn justify-start text-left font-normal"
            />
          </label>
          {parkingFeature !== false && normaliseVehicle(vehicle) && (
            <GuestParkingPicker value={parking} onChange={setParking} />
          )}
          <div className="flex flex-wrap gap-[var(--g-gap)]">
            <button
              type="button"
              className="g-btn g-btn-primary min-w-[14rem]"
              disabled={busy}
              onClick={() => void admit()}
            >
              ✓ {t('gate.pass.admit')}
            </button>
            <button type="button" className="g-btn min-w-[10rem]" onClick={reset}>
              {t('gate.visitor.cancel')}
            </button>
          </div>
        </section>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          <section className="flex flex-col gap-3" aria-label={t('gate.pass.scanTitle')}>
            <h2 className="text-[1.25rem] font-semibold">{t('gate.pass.scanTitle')}</h2>
            {!canScan ? (
              <p className="text-[var(--g-muted)]">{t('gate.pass.noCamera')}</p>
            ) : scanning ? (
              <>
                <Suspense fallback={<p>{t('gate.pass.cameraStarting')}</p>}>
                  <Scanner onResult={onScan} onError={onScanError} />
                </Suspense>
                <button type="button" className="g-btn" onClick={() => setScanning(false)}>
                  {t('gate.pass.stopCamera')}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="g-btn g-btn-primary min-h-[8rem] text-[1.5rem]"
                disabled={busy}
                onClick={() => {
                  setError(null);
                  setScanning(true);
                }}
              >
                ⌗ {t('gate.pass.scan')}
              </button>
            )}
          </section>
          <section className="flex flex-col gap-3" aria-label={t('gate.pass.codeTitle')}>
            <h2 className="text-[1.25rem] font-semibold">{t('gate.pass.codeTitle')}</h2>
            <output
              className="g-btn justify-start text-[2rem] font-bold tracking-[0.4em]"
              aria-label={t('gate.pass.codeValue', { count: code.length })}
              data-testid="gate-pass-code"
            >
              {code.padEnd(6, '·')}
            </output>
            {lockLeft > 0 && (
              <p role="alert" className="g-tone-amber rounded-xl p-3">
                {t('gate.pass.codeLockedFor', { minutes: Math.ceil(lockLeft / 60_000) })}
              </p>
            )}
            <Keypad
              value={code}
              onChange={setCode}
              maxLength={6}
              label={t('gate.pass.codeTitle')}
              disabled={busy || lockLeft > 0}
            />
            <button
              type="button"
              className="g-btn g-btn-primary max-w-[22rem]"
              disabled={busy || code.length !== 6 || lockLeft > 0}
              onClick={() => void check({ code })}
            >
              {t('gate.pass.check')}
            </button>
          </section>
        </div>
      )}
    </main>
  );
}
