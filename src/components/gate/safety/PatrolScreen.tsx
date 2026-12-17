'use client';
/**
 * Patrol (spec 27 F13, Premium `features.patrol`; BR-27-50, BR-27-59; module 17 8.6): the rounds due (last and next
 * 12 hours, cached sealed every 5 minutes for offline scans), Start round and Extra round (online only), and the
 * checkpoint scan: QR / NFC / code, observation, note, optional photo (media queue) and incident, one-shot location.
 * The scan is queued as `PATROL_SCAN`. Offline the checkpoint name shows only when a past scan taught it; queued scans
 * count toward the progress by distinct token. A scan of a closed round comes back `ROUND_CLOSED` ("Scan too late").
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { gateClock } from '@/lib/gate/clock';
import { uuid } from '@/lib/gate/crypto';
import { useEngineState, useGateEngine, useGateSession } from '@/lib/gate/GateProvider';
import { actorOptions } from '@/lib/gate/session/handover';
import { useT, type MessageKey } from '@/lib/i18n';
import { gateSafetyService, type PatrolRound, type PatrolScanResult } from '@/services/gate/safety.service';
import type { Observation, ScanMethod } from '@/types/gate';
import { failureOf } from '@/components/gate/visitors/errorText';
import { useDeviceFacts, useFeature, useGatePermission } from '@/components/gate/home/hooks';
import { PERMISSIONS } from '@/constants/permissions';
import { CheckpointScan } from './CheckpointScan';
import { EvidencePhotos } from './EvidencePhotos';
import {
  ROUNDS_POLL_MS,
  canStart,
  checkpointName,
  oneShotLocation,
  progressOf,
  queuedTokens,
  readPatrolCache,
  roundsDue,
  scanNoteValid,
  writePatrolCache,
  type Fix,
  type PatrolCache,
} from './patrol';
import { hhmm, safetyErrKey } from './text';
import { usePoll } from './usePoll';
import { HomeButton } from '../shell/GateLink';
import { useResubmit } from '@/lib/gate/resubmit';

const OBSERVATIONS: Observation[] = [
  'ALL_OK',
  'LIGHT_NOT_WORKING',
  'DOOR_OPEN',
  'WATER_LEAK',
  'SUSPICIOUS_PERSON',
  'FIRE_HAZARD',
  'OTHER',
];

type Msg = { key: MessageKey; tone: 'ok' | 'bad' | 'info'; values?: Record<string, string | number> };

export function PatrolScreen() {
  const { t } = useT();
  const engine = useGateEngine();
  const state = useEngineState();
  const online = state.connectivity === 'ONLINE' || state.connectivity === 'DEGRADED';
  const feature = useFeature('patrol');
  const canView = useGatePermission(PERMISSIONS.gate.patrol.view);
  const canCreate = useGatePermission(PERMISSIONS.gate.patrol.create);
  const tz = useDeviceFacts()?.timezone;
  const [cache, setCache] = useState<PatrolCache | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [queued, setQueued] = useState<Map<number, Set<string>>>(new Map());
  const [scanning, setScanning] = useState<number | null>(null);
  const [msg, setMsg] = useState<Msg | null>(null);
  const [busy, setBusy] = useState(false);

  const fromDisk = useRef<PatrolCache | null>(null);
  useEffect(() => {
    let live = true;
    void readPatrolCache(engine).then(c => {
      if (!live) return;
      if (c) {
        fromDisk.current = c;
        setCache(prev => prev ?? c);
      }
      setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, [engine]);

  // every change that did not come from the disk is written back sealed (BR-27-50)
  useEffect(() => {
    if (cache && cache !== fromDisk.current) void writePatrolCache(engine, cache);
  }, [cache, engine]);

  const save = useCallback((patch: Partial<PatrolCache>) => {
    setCache(prev => ({
      at: Date.now(),
      rounds: prev?.rounds ?? [],
      tokens: prev?.tokens ?? {},
      ...patch,
    }));
  }, []);

  const refresh = usePoll(
    async () => {
      const rounds = await gateSafetyService.rounds();
      save({ rounds });
      setLoaded(true);
    },
    ROUNDS_POLL_MS,
    // the config says Premium (402 otherwise); unknown config = wait for it
    feature === true && canView,
  );

  // queued scans (progress by distinct token), re-read when the outbox moves
  const outboxTick = `${state.counts.queued}:${state.lastSyncAt ?? ''}`;
  useEffect(() => {
    let live = true;
    void engine
      .listOutbox({ status: ['PENDING', 'SENDING', 'HELD'] })
      .then(items => live && setQueued(queuedTokens(items)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [engine, outboxTick]);

  const now = gateClock.now();
  const due = roundsDue(cache?.rounds ?? [], now);

  if (feature === false)
    return (
      <main className="mx-auto flex max-w-3xl flex-col gap-4 p-6" data-testid="gate-patrol">
        <HomeButton />
        <p className="g-tone-muted rounded-xl p-4">{t('gate.safety.patrol.notInPlan')}</p>
      </main>
    );

  const start = async (r: PatrolRound) => {
    setBusy(true);
    setMsg(null);
    try {
      await gateSafetyService.startRound(r.id, uuid());
      setMsg({ key: 'gate.safety.patrol.started', tone: 'ok' });
      refresh();
    } catch (e) {
      setMsg({ key: safetyErrKey(failureOf(e).code), tone: 'bad' });
    } finally {
      setBusy(false);
    }
  };
  const extraRound = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await gateSafetyService.adHocRound(uuid());
      save({ rounds: [...(cache?.rounds ?? []).filter(x => x.id !== r.id), r] });
      setMsg({ key: 'gate.safety.patrol.started', tone: 'ok' });
      refresh();
    } catch (e) {
      setMsg({ key: safetyErrKey(failureOf(e).code), tone: 'bad' });
    } finally {
      setBusy(false);
    }
  };

  const round = scanning !== null ? (cache?.rounds.find(r => r.id === scanning) ?? null) : null;
  return (
    <main
      className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-4 p-4 md:p-6"
      data-testid="gate-patrol"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <HomeButton />
          <h1 className="text-[1.75rem] font-bold">{t('gate.safety.patrol.title')}</h1>
        </div>
        {canCreate && (
          <button
            type="button"
            className="g-btn"
            disabled={!online || busy}
            onClick={() => void extraRound()}
          >
            ＋ {t('gate.safety.patrol.extra')}
          </button>
        )}
      </div>
      {!online && (
        <p role="status" className="g-tone-amber rounded-xl p-3 font-semibold">
          !{' '}
          {t('gate.safety.patrol.offline', {
            time: cache ? hhmm(new Date(cache.at).toISOString(), tz) : '—',
          })}
        </p>
      )}
      {msg && <Message msg={msg} />}

      {round ? (
        <ScanPanel
          round={round}
          cache={cache}
          online={online}
          onCancel={() => setScanning(null)}
          onDone={(m, learned) => {
            setMsg(m);
            setScanning(null);
            if (learned) save({ tokens: { ...(cache?.tokens ?? {}), ...learned } });
            refresh();
          }}
        />
      ) : (
        <section aria-label={t('gate.safety.patrol.due')} className="flex min-w-0 flex-col gap-3">
          <h2 className="text-[1.25rem] font-bold">{t('gate.safety.patrol.due')}</h2>
          {!loaded && <p>{t('gate.safety.loading')}</p>}
          {loaded && due.length === 0 && (
            <p className="g-tone-muted rounded-xl p-4" data-testid="gate-patrol-none">
              {t('gate.safety.patrol.none')}
            </p>
          )}
          <ul className="grid gap-[var(--g-gap)] md:grid-cols-2">
            {due.map(r => {
              const p = progressOf(r, queued.get(r.id), cache?.tokens ?? {});
              return (
                <li
                  key={r.id}
                  className="flex min-w-0 flex-col gap-2 rounded-2xl border border-[var(--g-line,#8884)] p-4"
                  data-testid={`gate-round-${r.id}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[1.25rem] font-bold">
                      {r.planName ?? t('gate.safety.patrol.adHoc')}
                    </span>
                    <span className="g-chip">{t(`gate.safety.patrol.status.${r.status}` as MessageKey)}</span>
                  </div>
                  <p>
                    {t('gate.safety.patrol.window', {
                      from: hhmm(r.scheduledStart, tz),
                      to: hhmm(r.windowEnd, tz),
                    })}
                  </p>
                  <p className="font-semibold" aria-live="polite">
                    {t('gate.safety.patrol.progress', { done: p.done, total: p.expected })}
                    {p.queued > 0 ? ` · ${t('gate.safety.patrol.queued', { n: p.queued })}` : ''}
                  </p>
                  <ul className="flex flex-wrap gap-2 text-[0.95rem]">
                    {r.checkpoints.map(c => (
                      <li key={c.id} className={`g-chip ${c.scanned ? 'g-tone-ok' : 'g-tone-muted'}`}>
                        {c.scanned ? '✓' : '○'} {c.name}
                      </li>
                    ))}
                  </ul>
                  <div className="grid grid-cols-2 gap-[var(--g-gap)]">
                    {canStart(r, now) && canCreate && (
                      <button
                        type="button"
                        className="g-btn min-w-0"
                        disabled={!online || busy}
                        onClick={() => void start(r)}
                      >
                        ▶ {t('gate.safety.patrol.start')}
                      </button>
                    )}
                    {canCreate && (
                      <button
                        type="button"
                        className="g-btn g-btn-primary col-start-2 min-w-0"
                        onClick={() => {
                          setMsg(null);
                          setScanning(r.id);
                        }}
                      >
                        ⌗ {t('gate.safety.patrol.scan')}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </main>
  );
}

function Message({ msg }: { msg: Msg }) {
  const { t } = useT();
  const tone = msg.tone === 'bad' ? 'g-tone-red' : msg.tone === 'ok' ? 'g-tone-ok' : 'g-tone-blue';
  return (
    <p
      role={msg.tone === 'bad' ? 'alert' : 'status'}
      className={`${tone} rounded-xl p-3 text-[1.125rem] font-semibold`}
    >
      {msg.tone === 'bad' ? '! ' : msg.tone === 'ok' ? '✓ ' : 'i '}
      {t(msg.key, msg.values)}
    </p>
  );
}

function ScanPanel({
  round,
  cache,
  online,
  onCancel,
  onDone,
}: {
  round: PatrolRound;
  cache: PatrolCache | null;
  online: boolean;
  onCancel: () => void;
  onDone: (m: Msg, learned?: Record<string, number>) => void;
}) {
  const { t } = useT();
  const resubmit = useResubmit();
  const session = useGateSession();
  const incidents = useFeature('incidents') !== false;
  const [read, setRead] = useState<{ token: string; method: ScanMethod } | null>(null);
  const [fix, setFix] = useState<Promise<Fix | null> | null>(null);
  const [observation, setObservation] = useState<Observation>('ALL_OK');
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [makeIncident, setMakeIncident] = useState(false);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  const onToken = useCallback((token: string, method: ScanMethod) => {
    setRead({ token, method });
    // one-shot location at the moment of the scan; the first scan asks the permission (BR-27-59)
    setFix(oneShotLocation());
  }, []);

  const name = read ? checkpointName(read.token, cache?.tokens ?? {}, cache?.rounds ?? []) : null;

  const send = async () => {
    if (!read) return;
    setTouched(true);
    if (!scanNoteValid(observation, note)) return;
    setBusy(true);
    setError(null);
    try {
      const loc = fix ? await fix : null;
      const r = await resubmit.record(
        'PATROL_SCAN',
        {
          clientEventId: '',
          roundId: round.id,
          method: read.method,
          token: read.token,
          scannedAt: gateClock.nowIso(),
          ...(loc
            ? { latitude: loc.latitude, longitude: loc.longitude, accuracyMeters: loc.accuracyMeters }
            : {}),
          observation,
          ...(note.trim() ? { note: note.trim() } : {}),
          ...(makeIncident && observation !== 'ALL_OK' ? { createIncident: true } : {}),
        },
        { ...(photos[0] ? { photoLocalId: photos[0] } : {}), ...actorOptions(session) },
        `PATROL_SCAN:${round.id}:${read.token}`,
      );
      if (r.status === 'APPLIED' || r.status === 'CONFLICT') {
        const res = r.response as PatrolScanResult | undefined;
        const cp = res?.scan.checkpointId;
        const known = cp !== undefined ? round.checkpoints.find(c => c.id === cp)?.name : null;
        const label = known ?? name ?? '';
        if (res && !res.scan.isValid && res.scan.invalidReason)
          onDone(
            {
              key: `gate.safety.patrol.invalid.${res.scan.invalidReason}` as MessageKey,
              tone: 'info',
              values: { name: label },
            },
            cp !== undefined ? { [read.token]: cp } : undefined,
          );
        else
          onDone(
            {
              key: res?.duplicate ? 'gate.safety.patrol.already' : 'gate.safety.patrol.saved',
              tone: 'ok',
              values: { name: label },
            },
            cp !== undefined ? { [read.token]: cp } : undefined,
          );
      } else if (r.status === 'PENDING' || r.status === 'HELD' || r.status === 'SENDING') {
        onDone(
          name
            ? { key: 'gate.safety.patrol.savedOffline', tone: 'ok', values: { name } }
            : { key: 'gate.safety.patrol.savedNoName', tone: 'ok' },
        );
      } else
        setError(r.error?.code === 'ROUND_CLOSED' ? 'gate.code.ROUND_CLOSED' : safetyErrKey(r.error?.code));
    } catch (e) {
      setError(safetyErrKey(failureOf(e).code));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      className="flex min-w-0 flex-col gap-4"
      aria-label={t('gate.safety.patrol.scan')}
      data-testid="gate-patrol-scan"
    >
      <h2 className="text-[1.25rem] font-bold">
        {t('gate.safety.patrol.scanFor', { name: round.planName ?? t('gate.safety.patrol.adHoc') })}
      </h2>
      {!read ? (
        <CheckpointScan onToken={onToken} />
      ) : (
        <form
          className="flex min-w-0 flex-col gap-4"
          onSubmit={e => {
            e.preventDefault();
            void send();
          }}
        >
          <p
            className="g-tone-ok rounded-xl p-3 text-[1.25rem] font-semibold"
            aria-live="polite"
            data-testid="gate-cp-read"
          >
            ✓ {name ?? t(online ? 'gate.safety.patrol.readOk' : 'gate.safety.patrol.nameAfterSync')}
          </p>
          <fieldset className="flex min-w-0 flex-col gap-2">
            <legend className="mb-2 font-semibold">{t('gate.safety.patrol.observation')}</legend>
            <div className="grid grid-cols-2 gap-[var(--g-gap)] md:grid-cols-4">
              {OBSERVATIONS.map(o => (
                <button
                  key={o}
                  type="button"
                  aria-pressed={observation === o}
                  className={`g-btn min-w-0 ${observation === o ? 'g-btn-primary' : ''}`}
                  onClick={() => setObservation(o)}
                >
                  {observation === o ? '✓ ' : ''}
                  {t(`gate.safety.obs.${o}` as MessageKey)}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">
              {t(observation === 'OTHER' ? 'gate.safety.patrol.noteNeeded' : 'gate.safety.patrol.note')}
            </span>
            <textarea
              rows={2}
              value={note}
              maxLength={300}
              onChange={e => setNote(e.target.value)}
              aria-invalid={touched && !scanNoteValid(observation, note)}
              className="min-h-[4rem] rounded-xl border p-2 text-[1.125rem]"
            />
          </label>
          {touched && !scanNoteValid(observation, note) && (
            <p role="alert" className="font-semibold">
              ! {t('gate.safety.patrol.noteShort')}
            </p>
          )}
          <EvidencePhotos ids={photos} onChange={setPhotos} max={1} />
          {incidents && observation !== 'ALL_OK' && (
            <label className="flex min-h-[3rem] items-center gap-3">
              <input
                type="checkbox"
                className="h-7 w-7"
                checked={makeIncident}
                onChange={e => setMakeIncident(e.target.checked)}
              />
              {t('gate.safety.patrol.alsoIncident')}
            </label>
          )}
          {error && (
            <p role="alert" className="g-tone-red rounded-xl p-3 font-semibold">
              ! {t(error)}
            </p>
          )}
          <div className="grid grid-cols-2 gap-[var(--g-gap)]">
            <button type="button" className="g-btn min-w-0" onClick={() => setRead(null)}>
              {t('gate.safety.patrol.scanAgain')}
            </button>
            <button type="submit" className="g-btn g-btn-primary min-w-0" disabled={busy}>
              {t('gate.safety.patrol.saveScan')}
            </button>
          </div>
        </form>
      )}
      <button type="button" className="g-btn w-fit" onClick={onCancel}>
        {t('gate.safety.back')}
      </button>
    </section>
  );
}
