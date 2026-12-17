'use client';
/**
 * Shift Handover (spec 27 F22, US-27-13, BR-27-6, BR-27-7; gate-console README 11.3).
 *
 * - `HandoverInboxCard`: the incoming guard's summary from the shift login (`pendingHandover`: who, when, note,
 *   checklist, snapshot, handed to me) with Acknowledge and an optional note (`POST /gate/shift/handovers/:id/
 *   acknowledge`, online only). Kept in memory and sealed in `drafts` (`handoverInbox`), since no route re-reads it.
 *   Shown on Gate Home and on this screen.
 * - `ReliefHandoverCard`: during an offline shift change (BR-27-7) the relief guard sees the outgoing guard's stored
 *   note and checklist (the `SHIFT_END` outbox item); the server summary follows at their own sign-in.
 * - The end-of-shift form is the 27.2 End shift flow (`EndShiftForm`, with "hand over to").
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { PERMISSIONS } from '@/constants/permissions';
import { useGateEngine, useGateSession } from '@/lib/gate/GateProvider';
import { useGateNavigate } from '@/lib/gate/navigation';
import {
  acknowledgeHandover,
  handoverInbox,
  isShowable,
  type IncomingHandover,
} from '@/lib/gate/records/handoverInbox';
import { offlineHandover } from '@/lib/gate/session/handover';
import { useT, type MessageKey } from '@/lib/i18n';
import { HANDOVER_CHECKLIST_KEYS, type HandoverChecklist, type HandoverSnapshot } from '@/types/gate';
import { EndShiftForm } from '../auth/EndShiftButton';
import { DailyScreen, useClock } from '../daily/DailyScreen';
import { useOnline } from '../home/hooks';
import { codeText } from './text';
import { Checklist, HandoverInboxCard } from './HandoverInboxCard';

export { HandoverInboxCard, useIncomingHandover } from './HandoverInboxCard';

/** BR-27-7: the relief guard reads the outgoing guard's stored handover while it waits to be sent. */
export function ReliefHandoverCard() {
  const { t } = useT();
  const engine = useGateEngine();
  const session = useGateSession();
  const pending = useSyncExternalStore(offlineHandover.subscribe, offlineHandover.get, () => null);
  const [data, setData] = useState<{ note?: string; checklist?: HandoverChecklist } | null>(null);
  const relief = pending && session.localActor && session.localActor.userId !== pending.outgoing.userId;
  useEffect(() => {
    if (!relief || !pending) return;
    let live = true;
    void engine
      .listOutbox({ status: ['PENDING', 'SENDING', 'HELD'] })
      .catch(() => [])
      .then(list => {
        const it = list.find(i => i.clientEventId === pending.clientEventId);
        if (live && it)
          setData({
            note: typeof it.payload.note === 'string' ? it.payload.note : undefined,
            checklist: (it.payload.checklist as HandoverChecklist | undefined) ?? undefined,
          });
      });
    return () => {
      live = false;
    };
  }, [engine, relief, pending]);
  if (!relief || !pending) return null;
  return (
    <section className="g-tone-amber flex flex-col gap-3 rounded-2xl p-4" data-testid="gate-handover-relief">
      <h2 className="text-[1.25rem] font-bold">⇄ {t('gate.records.handover.reliefTitle')}</h2>
      <p>{t('gate.records.handover.relief', { name: pending.outgoing.name })}</p>
      {data?.note && (
        <blockquote className="rounded-xl bg-[var(--g-surface)] p-3 text-[var(--g-text)]">
          “{data.note}”
        </blockquote>
      )}
      {data?.checklist && <Checklist list={data.checklist} />}
    </section>
  );
}

export function HandoverScreen() {
  const { t } = useT();
  const session = useGateSession();
  const go = useGateNavigate();
  const [ended, setEnded] = useState(false);
  const relief = !!session.localActor && session.localActor.userId !== session.guard?.userId;
  return (
    <DailyScreen
      titleKey="gate.records.handover.title"
      feature="handover"
      perm={PERMISSIONS.gate.visitors.view}
      testId="gate-handover"
    >
      <HandoverInboxCard />
      <ReliefHandoverCard />
      {!ended && session.guard && !relief && (
        <section
          aria-label={t('gate.records.handover.outTitle')}
          className="flex flex-col gap-2 rounded-2xl border-[length:var(--g-border-w)] border-[var(--g-line)] bg-[var(--g-surface)] p-4"
        >
          <h2 className="text-[1.25rem] font-bold">{t('gate.records.handover.outTitle')}</h2>
          <EndShiftForm inline onClose={done => (done ? setEnded(true) : go('/gate'))} />
        </section>
      )}
    </DailyScreen>
  );
}
