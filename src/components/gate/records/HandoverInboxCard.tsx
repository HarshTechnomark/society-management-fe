'use client';
/**
 * The incoming guard's handover summary (spec 27 F22, US-27-13; gate-console README 11.3), shown on Gate Home and
 * on the Handover screen: who, when, note, checklist, snapshot, with Acknowledge (online only). Apart from
 * `HandoverScreen` so Gate Home does not load the whole handover screen (BR-27-64).
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useGateEngine, useGateSession } from '@/lib/gate/GateProvider';
import {
  acknowledgeHandover,
  handoverInbox,
  isShowable,
  type IncomingHandover,
} from '@/lib/gate/records/handoverInbox';
import { useT, type MessageKey } from '@/lib/i18n';
import { HANDOVER_CHECKLIST_KEYS, type HandoverChecklist, type HandoverSnapshot } from '@/types/gate';
import { useOnline } from '../home/hooks';
import { useClock } from '../daily/DailyScreen';
import { codeText } from './text';

/** The summary for the signed-in guard, or null. */
export function useIncomingHandover(): IncomingHandover | null {
  const engine = useGateEngine();
  const session = useGateSession();
  const h = useSyncExternalStore(handoverInbox.subscribe, handoverInbox.get, () => null);
  useEffect(() => {
    void handoverInbox.restore(engine);
  }, [engine]);
  const me = session.guard?.userId;
  return me !== undefined && h && h.forUserId === me && isShowable(h) ? h : null;
}

export function Checklist({ list }: { list: HandoverChecklist }) {
  const { t } = useT();
  return (
    <ul className="grid gap-1 sm:grid-cols-2" data-testid="gate-handover-checklist">
      {HANDOVER_CHECKLIST_KEYS.map(k => {
        const yes = list[k] === true;
        return (
          <li key={k} className={`rounded-xl px-3 py-2 ${yes ? 'g-tone-ok' : 'g-tone-amber'}`}>
            <span aria-hidden="true">{yes ? '✓ ' : '✗ '}</span>
            {t(`gate.endShift.item.${k}` as MessageKey)}:{' '}
            <strong>{t(yes ? 'gate.records.handover.yes' : 'gate.records.handover.no')}</strong>
          </li>
        );
      })}
    </ul>
  );
}

const SNAP: { key: keyof HandoverSnapshot; label: MessageKey }[] = [
  { key: 'insideCount', label: 'gate.records.handover.snap.inside' },
  { key: 'waitingCount', label: 'gate.records.handover.snap.waiting' },
  { key: 'deliveriesAtGate', label: 'gate.records.handover.snap.deliveries' },
  { key: 'openIncidents', label: 'gate.records.handover.snap.incidents' },
  { key: 'keysOut', label: 'gate.records.handover.snap.keys' },
];

export function HandoverInboxCard() {
  const { t } = useT();
  const engine = useGateEngine();
  const online = useOnline();
  const time = useClock(true);
  const h = useIncomingHandover();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ key: MessageKey; tone: string; requestId?: string } | null>(null);
  if (!h)
    return msg ? (
      <p role="status" className={`rounded-2xl p-3 ${msg.tone}`}>
        {t(msg.key)}
      </p>
    ) : null;

  const ack = async () => {
    setBusy(true);
    setMsg(null);
    const r = await acknowledgeHandover(engine, h, note);
    setBusy(false);
    if (r.kind === 'DONE') setMsg({ key: 'gate.records.handover.acked', tone: 'g-tone-ok' });
    else if (r.kind === 'GONE') setMsg({ key: 'gate.records.handover.gone', tone: 'g-tone-muted' });
    else if (r.kind === 'OFFLINE') setMsg({ key: 'gate.records.handover.needsNet', tone: 'g-tone-amber' });
    else setMsg({ key: codeText(r.code), tone: 'g-tone-red', requestId: r.requestId });
  };

  return (
    <section
      aria-label={t('gate.records.handover.inTitle')}
      className="g-tone-blue flex min-w-0 flex-col gap-3 rounded-2xl p-4"
      data-testid="gate-handover-inbox"
    >
      <h2 className="text-[1.25rem] font-bold">⇄ {t('gate.records.handover.inTitle')}</h2>
      <p className="font-semibold">
        {t('gate.records.handover.from', { name: h.fromGuard, time: time(h.endedAt ?? null) })}
      </p>
      <p>{t(h.handedToMe ? 'gate.records.handover.toYou' : 'gate.records.handover.toAny')}</p>
      {h.handoverNote ? (
        <blockquote
          className="rounded-xl bg-[var(--g-surface)] p-3 text-[var(--g-text)]"
          data-testid="gate-handover-note"
        >
          “{h.handoverNote}”
        </blockquote>
      ) : (
        <p className="text-[0.95rem]">{t('gate.records.handover.noNote')}</p>
      )}
      {h.handoverChecklist && <Checklist list={h.handoverChecklist} />}
      {h.handoverSnapshot && (
        <ul className="flex flex-wrap gap-[var(--g-gap)]" data-testid="gate-handover-snapshot">
          {SNAP.map(s => (
            <li
              key={s.key}
              className="flex min-w-[8rem] flex-col rounded-xl bg-[var(--g-surface)] px-3 py-2 text-[var(--g-text)]"
            >
              <span className="text-[1.5rem] font-bold tabular-nums">{h.handoverSnapshot![s.key]}</span>
              <span>{t(s.label)}</span>
            </li>
          ))}
        </ul>
      )}
      <label htmlFor="gate-handover-ack-note" className="font-semibold">
        {t('gate.records.handover.ackNote')}
      </label>
      <input
        id="gate-handover-ack-note"
        value={note}
        maxLength={300}
        onChange={e => setNote(e.target.value)}
        className="g-btn w-full min-w-0 justify-start text-left font-normal"
      />
      {msg && (
        <p role="status" className={`rounded-xl p-2 ${msg.tone}`}>
          {t(msg.key)}
          {msg.requestId && ` ${t('gate.error.requestId', { id: msg.requestId })}`}
        </p>
      )}
      <button
        type="button"
        className="g-btn g-btn-primary"
        disabled={busy || !online}
        onClick={() => void ack()}
        data-testid="gate-handover-ack"
      >
        ✓ {t('gate.records.handover.ack')}
      </button>
      {!online && <p className="text-[0.95rem]">{t('gate.records.handover.needsNet')}</p>}
    </section>
  );
}
