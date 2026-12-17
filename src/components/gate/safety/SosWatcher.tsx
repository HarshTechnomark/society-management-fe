'use client';
/**
 * SOS watcher (spec 27 F11, BR-27-58, BR-27-61, T27-40): polls `GET /gate/sos/active` every 10 s (5 s while an SOS
 * is on screen) while the guard's server session exists. A RAISED alert opens the red full-screen takeover with the
 * alarm, also over the Lock screen (acknowledging needs unlock). Open alerts that are not on screen are listed in a
 * pinned SOS line under the status strip. Everything here is memory only (BR-27-18).
 */
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useGateSession } from '@/lib/gate/GateProvider';
import { useT, type MessageKey } from '@/lib/i18n';
import { gateSafetyService, type SosActiveItem } from '@/services/gate/safety.service';
import { browserAlarm, type Alarm } from './alarm';
import { SosCard } from './SosCard';
import { sosBus } from './sosBus';
import { SOS_POLL_MS, SOS_POLL_OPEN_MS, isMine, sosPlace, sosView } from './sosState';
import { usePoll } from './usePoll';

/** Replaced in tests (no Web Audio in jsdom). */
export const safetyEnv: { alarm: (onChange: () => void) => Alarm } = { alarm: browserAlarm };

const add = (s: ReadonlySet<number>, id: number) => new Set([...s, id]);

export function SosWatcher({ enabled }: { enabled: boolean }) {
  const { t } = useT();
  const session = useGateSession();
  const locked = session.phase === 'LOCKED';
  const myUserId = session.guard?.userId ?? null;
  const [list, setList] = useState<SosActiveItem[]>([]);
  const [ackedHere, setAckedHere] = useState<ReadonlySet<number>>(new Set());
  const [closedHere, setClosedHere] = useState<ReadonlySet<number>>(new Set());
  const [openId, setOpenId] = useState<number | null>(null);
  const [hiddenForUnlock, setHiddenForUnlock] = useState(false);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [busTick, bump] = useReducer((n: number) => n + 1, 0);

  const alarmRef = useRef<Alarm | null>(null);
  const alarm = (alarmRef.current ??= safetyEnv.alarm(rerender));

  const view = useMemo(
    () => sosView(list, { myUserId, ackedHere, raisedHere: sosBus.raisedHere(), closedHere, openId }),
    // busTick: the tile raised an alert (raisedHere changed)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list, myUserId, ackedHere, closedHere, openId, busTick],
  );

  const refresh = usePoll(
    async () => setList(await gateSafetyService.activeSos()),
    view.current ? SOS_POLL_OPEN_MS : SOS_POLL_MS,
    enabled,
  );
  useEffect(
    () =>
      sosBus.subscribe(() => {
        bump();
        refresh();
      }),
    [refresh],
  );

  // the alarm follows the view (BR-27-58); nothing rings without a session
  useEffect(() => alarm.set(enabled && view.alarm), [alarm, enabled, view.alarm]);
  useEffect(() => () => alarm.dispose(), [alarm]);
  // after unlock the ringing alert takes the screen again (state adjusted while rendering, no effect)
  const [wasLocked, setWasLocked] = useState(locked);
  if (wasLocked !== locked) {
    setWasLocked(locked);
    if (!locked) setHiddenForUnlock(false);
  }

  if (!enabled) return null;
  const current = view.current;
  const showOverlay = !!current && !(locked && hiddenForUnlock);
  const lineItems = showOverlay ? view.others : current ? [current, ...view.others] : view.others;

  return (
    <>
      {lineItems.length > 0 && (
        <div
          role="alert"
          aria-live="assertive"
          className="g-tone-red flex flex-wrap items-center gap-2 px-4 py-2 text-[1rem] font-semibold"
          data-testid="gate-sos-line"
        >
          <span aria-hidden="true">SOS</span>
          {lineItems.map(a => (
            <button
              key={a.id}
              type="button"
              className="g-btn min-w-0 !min-h-[3rem]"
              onClick={() => {
                setHiddenForUnlock(false);
                setOpenId(a.id);
              }}
            >
              {t(`gate.home.sos.cat.${a.category}` as MessageKey)} · {sosPlace(a)} ·{' '}
              {t(a.status === 'RAISED' ? 'gate.safety.sos.statusRaised' : 'gate.safety.sos.statusAcked')}
            </button>
          ))}
        </div>
      )}
      {showOverlay && current && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-live="assertive"
          aria-label={t('gate.takeover.sos')}
          data-testid="gate-sos-takeover"
          data-forced={view.forced || undefined}
          className="g-sos-takeover fixed inset-0 z-[70] flex flex-col items-center overflow-y-auto p-4 text-center md:p-6"
        >
          {view.alarm && (
            <div
              aria-hidden="true"
              className="gate-sos-flash pointer-events-none fixed inset-0 animate-pulse bg-black/30 motion-reduce:animate-none motion-reduce:bg-transparent"
            />
          )}
          <div className="relative my-auto flex w-full justify-center">
            <SosCard
              key={current.id}
              alert={current}
              mine={isMine(current, myUserId, ackedHere)}
              forced={view.forced}
              locked={locked}
              ackedHere={ackedHere.has(current.id)}
              alarm={{
                sounding: alarm.sounding,
                blocked: alarm.blocked,
                silence: () => alarm.silence(),
                unblock: () => void alarm.unblock(),
              }}
              onAcked={id => {
                setAckedHere(s => add(s, id));
                setOpenId(id);
              }}
              keepOpen={setOpenId}
              onResolved={id => {
                setClosedHere(s => add(s, id));
                setOpenId(null);
              }}
              onClose={() => setOpenId(null)}
              onUnlock={() => {
                alarm.silence();
                setHiddenForUnlock(true);
              }}
              refresh={refresh}
            />
          </div>
        </div>
      )}
    </>
  );
}
