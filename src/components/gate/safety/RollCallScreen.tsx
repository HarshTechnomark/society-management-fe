'use client';
/**
 * Emergency roll-call (spec 27 F12, BR-27-68; module 16 8.29 / 8.30): flats by tower and floor, read online only and
 * polled every 10 s while open. Safe / Need help (a note of 5+ characters) are sent as lane B `EMERGENCY_RESPONSE`
 * items with `Idempotency-Key = clientEventId`; they need the server (offline the buttons are off). Contacts are
 * masked (module 16 masks them for guards).
 */
import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useEngineState, useGateSession } from '@/lib/gate/GateProvider';
import { actorOptions } from '@/lib/gate/session/handover';
import { useT, type MessageKey } from '@/lib/i18n';
import { ApiError } from '@/lib/apiClient';
import {
  gateSafetyService,
  type GateBroadcast,
  type GateRollUnit,
  type RollStatus,
} from '@/services/gate/safety.service';
import { failureOf } from '@/components/gate/visitors/errorText';
import { useDeviceFacts, useGatePermission } from '@/components/gate/home/hooks';
import { PERMISSIONS } from '@/constants/permissions';
import { broadcastStore, useBroadcasts } from './EmergencyBanner';
import {
  BANNER_POLL_MS,
  HELP_NOTE_MAX,
  ROLL_POLL_MS,
  countsOf,
  groupByFloor,
  helpNoteValid,
  withLocal,
} from './rollCall';
import { hhmm, safetyErrKey } from './text';
import { usePoll } from './usePoll';
import { HomeButton } from '../shell/GateLink';
import { useResubmit } from '@/lib/gate/resubmit';

type Filter = 'ALL' | RollStatus;
const FILTERS: Filter[] = ['ALL', 'NO_RESPONSE', 'NEED_HELP', 'SAFE'];
const STATUS_ICON: Record<RollStatus, string> = { SAFE: '✓', NEED_HELP: '!', NO_RESPONSE: '?' };
const STATUS_TONE: Record<RollStatus, string> = {
  SAFE: 'g-tone-ok',
  NEED_HELP: 'g-tone-red',
  NO_RESPONSE: 'g-tone-muted',
};
const MAX_PAGES = 20;

export function RollCallScreen() {
  const { t } = useT();
  const params = useSearchParams();
  const wanted = Number(params?.get('broadcast')) || null;
  const can = useGatePermission(PERMISSIONS.gate.sos.create);
  const list = useBroadcasts();
  const tz = useDeviceFacts()?.timezone;
  const conn = useEngineState().connectivity;
  const online = conn === 'ONLINE' || conn === 'DEGRADED';
  const [loadedOnce, setLoadedOnce] = useState(false);

  usePoll(
    async () => {
      broadcastStore.set(await gateSafetyService.activeBroadcasts());
      setLoadedOnce(true);
    },
    BANNER_POLL_MS,
    can,
  );

  const withRoll = list.filter(b => b.collectResponses);
  const chosen = withRoll.find(b => b.id === wanted) ?? withRoll[0] ?? null;
  const [picked, setPicked] = useState<number | null>(null);
  const broadcast = withRoll.find(b => b.id === picked) ?? chosen;

  return (
    <main
      className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-4 p-4 md:p-6"
      data-testid="gate-roll-call"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <HomeButton />
        <h1 className="text-[1.75rem] font-bold">{t('gate.safety.roll.title')}</h1>
      </div>
      {!online && (
        <p role="status" className="g-tone-amber rounded-xl p-3 font-semibold">
          ! {t('gate.safety.roll.offline')}
        </p>
      )}
      {withRoll.length > 1 && (
        <div className="flex flex-wrap gap-2" role="tablist" aria-label={t('gate.safety.roll.pick')}>
          {withRoll.map(b => (
            <button
              key={b.id}
              type="button"
              role="tab"
              aria-selected={b.id === broadcast?.id}
              className={`g-btn min-w-0 ${b.id === broadcast?.id ? 'g-btn-primary' : ''}`}
              onClick={() => setPicked(b.id)}
            >
              {t(`gate.safety.type.${b.type}` as MessageKey)} · {hhmm(b.startedAt, tz)}
            </button>
          ))}
        </div>
      )}
      {!broadcast && (online ? loadedOnce || list.length > 0 : true) && (
        <p className="g-tone-muted rounded-xl p-4 text-[1.125rem]" data-testid="gate-roll-none">
          {t('gate.safety.roll.none')}
        </p>
      )}
      {broadcast && <RollCall key={broadcast.id} broadcast={broadcast} online={online} />}
    </main>
  );
}

function RollCall({ broadcast, online }: { broadcast: GateBroadcast; online: boolean }) {
  const { t } = useT();
  const tz = useDeviceFacts()?.timezone;
  const [units, setUnits] = useState<GateRollUnit[] | null>(null);
  const [error, setError] = useState<{ key: MessageKey; requestId?: string } | null>(null);
  const [local, setLocal] = useState<ReadonlyMap<number, RollStatus>>(new Map());
  const [filter, setFilter] = useState<Filter>('ALL');

  const load = useCallback(async () => {
    try {
      const all: GateRollUnit[] = [];
      for (let page = 1; page <= MAX_PAGES; page++) {
        const r = await gateSafetyService.rollCall(broadcast.id, page);
        all.push(...r.data);
        if (!r.pagination || page >= r.pagination.totalPages) break;
      }
      setUnits(all);
      setError(null);
    } catch (e) {
      const f = failureOf(e);
      setError({ key: safetyErrKey(f.code), requestId: e instanceof ApiError ? e.requestId : undefined });
    }
  }, [broadcast.id]);
  const refresh = usePoll(load, ROLL_POLL_MS, true);

  const shown = useMemo(() => withLocal(units ?? [], local), [units, local]);
  const counts = countsOf(shown);
  const groups = useMemo(
    () => groupByFloor(filter === 'ALL' ? shown : shown.filter(u => u.status === filter)),
    [shown, filter],
  );

  return (
    <section className="flex min-w-0 flex-col gap-4" aria-label={broadcast.title}>
      <div className="g-tone-red flex min-w-0 flex-col gap-1 rounded-2xl p-4">
        <p className="flex flex-wrap items-center gap-2 text-[1.25rem] font-bold">
          {broadcast.isDrill && (
            <span className="g-chip bg-white !text-black">{t('gate.safety.banner.drill')}</span>
          )}
          {t(`gate.safety.type.${broadcast.type}` as MessageKey)} · {broadcast.title}
        </p>
        <p className="break-words">{broadcast.lastUpdateMessage ?? broadcast.message}</p>
        <p className="text-[0.95rem]">
          {t('gate.safety.roll.started', { time: hhmm(broadcast.startedAt, tz) })}
        </p>
      </div>

      <ul className="flex flex-wrap gap-2" aria-live="polite" data-testid="gate-roll-counts">
        <li className="g-chip g-tone-ok">✓ {t('gate.safety.roll.countSafe', { n: counts.safe })}</li>
        <li className="g-chip g-tone-red">! {t('gate.safety.roll.countHelp', { n: counts.needHelp })}</li>
        <li className="g-chip g-tone-muted">? {t('gate.safety.roll.countNone', { n: counts.noResponse })}</li>
      </ul>

      <div className="flex flex-wrap gap-2" role="group" aria-label={t('gate.safety.roll.filter')}>
        {FILTERS.map(f => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            className={`g-btn min-w-0 ${filter === f ? 'g-btn-primary' : ''}`}
            onClick={() => setFilter(f)}
          >
            {t(`gate.safety.roll.filter.${f}` as MessageKey)}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="g-tone-red rounded-xl p-3">
          <p className="font-semibold">! {t(error.key)}</p>
          {error.requestId && (
            <p className="text-[0.8rem]">{t('gate.error.requestId', { id: error.requestId })}</p>
          )}
          <button type="button" className="g-btn mt-2" onClick={refresh}>
            {t('gate.safety.retry')}
          </button>
        </div>
      )}
      {units === null && !error && <p>{t('gate.safety.loading')}</p>}
      {units !== null && groups.length === 0 && (
        <p className="g-tone-muted rounded-xl p-4">{t('gate.safety.roll.empty')}</p>
      )}

      {groups.map(g => (
        <section
          key={g.key}
          className="flex min-w-0 flex-col gap-2"
          aria-label={floorTitle(t, g.buildingCode, g.floor)}
        >
          <h2 className="text-[1.25rem] font-bold">
            {floorTitle(t, g.buildingCode, g.floor)}{' '}
            <span className="text-[1rem] font-normal">
              · {t('gate.safety.roll.floorCounts', { safe: g.safe, help: g.needHelp, total: g.units.length })}
            </span>
          </h2>
          <ul className="grid gap-[var(--g-gap)] md:grid-cols-2 lg:grid-cols-3">
            {g.units.map(u => (
              <FlatRow
                key={u.unitId}
                broadcastId={broadcast.id}
                unit={u}
                online={online}
                onAnswered={(id, s) => {
                  setLocal(m => new Map(m).set(id, s));
                  refresh();
                }}
              />
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
}

const floorTitle = (t: ReturnType<typeof useT>['t'], building: string | null, floor: number | null) =>
  [
    building ? t('gate.safety.roll.tower', { code: building }) : null,
    floor !== null ? t('gate.safety.roll.floor', { n: floor }) : null,
  ]
    .filter(Boolean)
    .join(' · ') || t('gate.safety.roll.otherFlats');

function FlatRow({
  broadcastId,
  unit,
  online,
  onAnswered,
}: {
  broadcastId: number;
  unit: GateRollUnit;
  online: boolean;
  onAnswered: (unitId: number, s: RollStatus) => void;
}) {
  const { t } = useT();
  const resubmit = useResubmit();
  const session = useGateSession();
  const [helpOpen, setHelpOpen] = useState(false);
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ key: MessageKey; bad: boolean } | null>(null);

  const send = async (status: 'SAFE' | 'NEED_HELP') => {
    if (status === 'NEED_HELP') {
      setTouched(true);
      if (!helpNoteValid(note)) return;
    }
    if (!online) return setMsg({ key: 'gate.safety.err.needsInternet', bad: true });
    setBusy(true);
    setMsg(null);
    try {
      const r = await resubmit.record(
        'EMERGENCY_RESPONSE',
        { status, unitId: unit.unitId, ...(status === 'NEED_HELP' ? { note: note.trim() } : {}) },
        { targetId: broadcastId, ...actorOptions(session) },
        `EMERGENCY_RESPONSE:${broadcastId}:${unit.unitId}`,
      );
      if (r.status === 'REJECTED' || r.status === 'EXPIRED')
        setMsg({ key: safetyErrKey(r.error?.code), bad: true });
      else {
        onAnswered(unit.unitId, status);
        setHelpOpen(false);
        setNote('');
        setTouched(false);
        setMsg({ key: r.status === 'APPLIED' ? 'gate.safety.roll.sent' : 'gate.queue.saved', bad: false });
      }
    } catch (e) {
      setMsg({ key: safetyErrKey(failureOf(e).code), bad: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <li
      className="flex min-w-0 flex-col gap-2 rounded-2xl border border-[var(--g-line,#8884)] p-3"
      data-testid={`gate-roll-${unit.unitId}`}
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <span className="text-[1.25rem] font-bold">{unit.unitLabel}</span>
        <span className={`g-chip ${STATUS_TONE[unit.status]}`}>
          {STATUS_ICON[unit.status]} {t(`gate.safety.roll.status.${unit.status}` as MessageKey)}
          {unit.peopleCount ? ` · ${t('gate.safety.roll.people', { n: unit.peopleCount })}` : ''}
        </span>
      </div>
      {unit.note && <p className="break-words text-[0.95rem]">“{unit.note}”</p>}
      {unit.contacts.length > 0 && (
        <p className="min-w-0 break-words text-[0.95rem]">
          {unit.contacts.map(c => `${c.name} ${c.mobile}`).join(' · ')}
        </p>
      )}
      <div className="grid grid-cols-2 gap-[var(--g-gap)]">
        <button
          type="button"
          className="g-btn min-w-0 g-tone-ok"
          disabled={busy || !online}
          onClick={() => void send('SAFE')}
          aria-label={t('gate.safety.roll.safeFor', { flat: unit.unitLabel })}
        >
          ✓ {t('gate.safety.roll.safe')}
        </button>
        <button
          type="button"
          className="g-btn min-w-0 g-tone-red"
          disabled={busy || !online}
          aria-expanded={helpOpen}
          onClick={() => setHelpOpen(o => !o)}
          aria-label={t('gate.safety.roll.helpFor', { flat: unit.unitLabel })}
        >
          ! {t('gate.safety.roll.help')}
        </button>
      </div>
      {helpOpen && (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">{t('gate.safety.roll.helpNote')}</span>
            <textarea
              rows={2}
              value={note}
              maxLength={HELP_NOTE_MAX}
              onChange={e => setNote(e.target.value)}
              aria-invalid={touched && !helpNoteValid(note)}
              className="min-h-[4rem] rounded-xl border p-2 text-[1.125rem]"
            />
          </label>
          {touched && !helpNoteValid(note) && (
            <p role="alert" className="font-semibold">
              ! {t('gate.safety.roll.helpNoteShort')}
            </p>
          )}
          <button
            type="button"
            className="g-btn g-btn-primary"
            disabled={busy || !online}
            onClick={() => void send('NEED_HELP')}
          >
            {t('gate.safety.roll.helpSend')}
          </button>
        </div>
      )}
      {msg && (
        <p
          role={msg.bad ? 'alert' : 'status'}
          className={`rounded-xl p-2 font-semibold ${msg.bad ? 'g-tone-red' : 'g-tone-ok'}`}
        >
          {msg.bad ? '! ' : '✓ '}
          {t(msg.key)}
        </p>
      )}
    </li>
  );
}
