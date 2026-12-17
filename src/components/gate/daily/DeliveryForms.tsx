'use client';
/** Receive, collect and return forms of the Parcel Register (F07). */
import { useEffect, useState } from 'react';
import type { GateEngine, OutboxView, RecordResult } from '@/lib/gate/engine.types';
import { useT, type MessageKey } from '@/lib/i18n';
import type { BootstrapUnit } from '@/types/gate';
import { useOnline } from '../home/hooks';
import { FlatPicker } from '../visitors/FlatPicker';
import { failureOf } from '../visitors/errorText';
import { Keypad } from '../visitors/Keypad';
import { PhotoCapture } from '../visitors/PhotoCapture';
import { ErrorNote, Field, type ShownError } from './DailyScreen';
import { dailyCodeKey } from './errorText';
import { correctedNow, useActor } from './hooks';
import { loadList, saveList } from './listCache';
import {
  addCourierUse,
  courierTiles,
  isCollectCode,
  validName,
  type CourierUse,
  type ParcelRow,
} from './rules';
import { useResubmit } from '@/lib/gate/resubmit';
import { resendOptions } from '../records/useResendSource';

/** APPLIED / CONFLICT → done text; PENDING / HELD → saved text; REJECTED → error. */
function outcome(
  r: RecordResult,
  doneKey: MessageKey,
  savedKey: MessageKey = 'gate.queue.saved',
): { ok: MessageKey } | { error: ShownError } {
  if (r.status === 'REJECTED') {
    const f = failureOf(r.error);
    return { error: { key: dailyCodeKey(f.code), requestId: f.requestId } };
  }
  return { ok: r.status === 'PENDING' || r.status === 'HELD' ? savedKey : doneKey };
}

const thrown = (e: unknown): ShownError => {
  const f = failureOf(e);
  return { key: dailyCodeKey(f.code), requestId: f.requestId };
};

function useCouriers(engine: GateEngine): { tiles: string[]; remember: (name: string) => Promise<void> } {
  const [history, setHistory] = useState<CourierUse[]>([]);
  useEffect(() => {
    let live = true;
    void loadList<CourierUse[]>(engine, 'couriers')
      .then(s => live && s && setHistory(s.value))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [engine]);
  return {
    tiles: courierTiles(history, correctedNow()),
    remember: async name => {
      const stored = (await loadList<CourierUse[]>(engine, 'couriers').catch(() => null))?.value ?? [];
      await saveList(engine, 'couriers', addCourierUse(stored, name, correctedNow())).catch(() => undefined);
    },
  };
}

export function ReceiveForm({
  units,
  engine,
  onDone,
  source = null,
}: {
  units: BootstrapUnit[];
  engine: GateEngine;
  onDone: (key: MessageKey) => void;
  /** A refused `DELIVERY_RECEIVE` to correct (Failure Queue "Edit and resubmit", BR-27-31). */
  source?: OutboxView | null;
}) {
  const { t } = useT();
  const actor = useActor();
  const resubmit = useResubmit();
  const couriers = useCouriers(engine);
  const [unit, setUnit] = useState<BootstrapUnit | null>(null);
  const [courier, setCourier] = useState<string | null>(null);
  const [otherName, setOtherName] = useState('');
  const [recipient, setRecipient] = useState('');
  const [count, setCount] = useState(1);
  const [shelf, setShelf] = useState('');
  const [perishable, setPerishable] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [errors, setErrors] = useState<Partial<Record<'unit' | 'courier', MessageKey>>>({});
  const [error, setError] = useState<ShownError | null>(null);
  const [busy, setBusy] = useState(false);

  const courierName = courier === 'Other' ? otherName.trim() : (courier ?? '');

  // prefill once from the refused item (while rendering), after the flat list is loaded; a flat that is gone stays empty
  const [prefilled, setPrefilled] = useState<string | null>(null);
  if (source && units.length > 0 && prefilled !== source.clientEventId) {
    setPrefilled(source.clientEventId);
    const p = source.payload ?? {};
    const str = (v: unknown) => (typeof v === 'string' ? v : '');
    setUnit(units.find(u => u.id === p.unitId) ?? null);
    const name = str(p.courierName);
    if (name && couriers.tiles.includes(name) && name !== 'Other') setCourier(name);
    else if (name) {
      setCourier('Other');
      setOtherName(name);
    }
    setRecipient(str(p.recipientName));
    setCount(typeof p.packageCount === 'number' ? p.packageCount : 1);
    setShelf(str(p.shelfLabel));
    setPerishable(p.isPerishable === true);
  }

  const submit = async () => {
    const e: typeof errors = {};
    if (!unit) e.unit = 'gate.daily.delivery.err.flat';
    if (!validName(courierName, 2, 60)) e.courier = 'gate.daily.delivery.err.courier';
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    setError(null);
    try {
      const r = await resubmit.record(
        'DELIVERY_RECEIVE',
        {
          clientEventId: '',
          unitId: unit!.id,
          courierName,
          ...(recipient.trim() ? { recipientName: recipient.trim() } : {}),
          packageCount: count,
          ...(shelf.trim() ? { shelfLabel: shelf.trim() } : {}),
          isPerishable: perishable,
        },
        { ...(photo ? { photoLocalId: photo } : {}), ...actor, ...resendOptions(source) },
      );
      const o = outcome(r, 'gate.daily.delivery.received');
      if ('error' in o) return setError(o.error);
      await couriers.remember(courierName);
      onDone(o.ok);
    } catch (err) {
      setError(thrown(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="flex min-w-0 flex-col gap-4"
      data-testid="gate-delivery-receive"
      onSubmit={e => {
        e.preventDefault();
        void submit();
      }}
    >
      <section className="flex min-w-0 flex-col gap-2" aria-label={t('gate.visitor.flat.label')}>
        <span className="text-[1.125rem] font-semibold">{t('gate.visitor.flat.label')}</span>
        <FlatPicker units={units} value={unit?.id ?? null} onChange={setUnit} />
        {errors.unit && <p className="text-[var(--g-bad)]">{t(errors.unit)}</p>}
      </section>
      <section className="flex min-w-0 flex-col gap-2" aria-label={t('gate.daily.delivery.courier')}>
        <span className="text-[1.125rem] font-semibold">{t('gate.daily.delivery.courier')}</span>
        <div className="grid min-w-0 grid-cols-2 gap-[var(--g-gap)] sm:grid-cols-3 md:grid-cols-5">
          {couriers.tiles.map(c => (
            <button
              key={c}
              type="button"
              aria-pressed={courier === c}
              className={`g-btn min-w-0 ${courier === c ? 'g-tone-blue' : ''}`}
              onClick={() => setCourier(c)}
            >
              {c === 'Other' ? t('gate.daily.delivery.otherCourier') : c}
            </button>
          ))}
        </div>
        {courier === 'Other' && (
          <Field
            id="dl-courier"
            label={t('gate.daily.delivery.courierName')}
            value={otherName}
            onChange={setOtherName}
            maxLength={60}
          />
        )}
        {errors.courier && <p className="text-[var(--g-bad)]">{t(errors.courier)}</p>}
      </section>
      <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2">
        <Field
          id="dl-recipient"
          label={`${t('gate.daily.delivery.recipient')} ${t('gate.visitor.optional')}`}
          value={recipient}
          onChange={setRecipient}
          maxLength={120}
        />
        <Field
          id="dl-shelf"
          label={`${t('gate.daily.delivery.shelfLabel')} ${t('gate.visitor.optional')}`}
          value={shelf}
          onChange={setShelf}
          maxLength={20}
        />
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <span className="text-[1.125rem] font-semibold">{t('gate.daily.delivery.packages')}</span>
        <button
          type="button"
          className="g-btn w-14"
          aria-label={t('gate.daily.delivery.fewer')}
          onClick={() => setCount(c => Math.max(1, c - 1))}
        >
          −
        </button>
        <span className="min-w-[2rem] text-center text-[1.5rem] font-bold" data-testid="gate-delivery-count">
          {count}
        </span>
        <button
          type="button"
          className="g-btn w-14"
          aria-label={t('gate.daily.delivery.more')}
          onClick={() => setCount(c => Math.min(20, c + 1))}
        >
          +
        </button>
        <button
          type="button"
          aria-pressed={perishable}
          className={`g-btn ${perishable ? 'g-tone-amber' : ''}`}
          onClick={() => setPerishable(p => !p)}
        >
          ❄ {t('gate.daily.delivery.perishable')}
        </button>
      </div>
      <PhotoCapture photoLocalId={photo} onChange={setPhoto} required={false} />
      <ErrorNote error={error} />
      <button type="submit" className="g-btn g-btn-primary w-full max-w-md" disabled={busy}>
        📦 {t('gate.daily.delivery.save')}
      </button>
    </form>
  );
}

function ParcelHead({ row }: { row: ParcelRow }) {
  return (
    <p className="text-[1.25rem] font-semibold break-words">
      {row.unitLabel} · {row.courierName}
      {row.recipientName ? ` · ${row.recipientName}` : ''}
    </p>
  );
}

const targetOf = (row: ParcelRow) =>
  row.id !== null ? { targetId: row.id } : { targetClientEventId: row.clientEventId! };

export function CollectPanel({
  row,
  onDone,
  onCancel,
}: {
  row: ParcelRow;
  onDone: (key: MessageKey) => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const resubmit = useResubmit();
  const online = useOnline();
  const actor = useActor();
  const [code, setCode] = useState('');
  const [name, setName] = useState(row.recipientName ?? '');
  const [errors, setErrors] = useState<Partial<Record<'code' | 'name', MessageKey>>>({});
  const [error, setError] = useState<ShownError | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const e: typeof errors = {};
    if (!isCollectCode(code)) e.code = 'gate.daily.delivery.err.code';
    if (!validName(name)) e.name = 'gate.daily.delivery.err.name';
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    setError(null);
    try {
      const r = await resubmit.record(
        'DELIVERY_COLLECT',
        { method: 'CODE', code, collectedByName: name.trim() },
        { ...targetOf(row), ...actor },
      );
      const o = outcome(r, 'gate.daily.delivery.collected', 'gate.daily.delivery.collectSaved');
      if ('error' in o) {
        setCode('');
        return setError(o.error);
      }
      onDone(o.ok);
    } catch (err) {
      setError(thrown(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex min-w-0 flex-col gap-4" data-testid="gate-delivery-collect">
      <h2 className="text-[1.5rem] font-bold">{t('gate.daily.delivery.collectTitle')}</h2>
      <ParcelHead row={row} />
      {row.codeLocked && (
        <p role="alert" className="g-tone-red rounded-2xl p-3 font-semibold">
          {t('gate.daily.err.codeLocked')}
        </p>
      )}
      {!online && (
        <p
          role="status"
          className="g-tone-amber rounded-2xl p-3 font-semibold"
          data-testid="gate-delivery-offline-code"
        >
          ⓘ {t('gate.daily.delivery.codeLater')}
        </p>
      )}
      <div className="flex min-w-0 flex-col gap-2">
        <span className="text-[1.125rem] font-semibold" id="dl-code-label">
          {t('gate.daily.delivery.code')}
        </span>
        <output
          aria-labelledby="dl-code-label"
          className="g-chip min-h-[3.5rem] min-w-[10rem] text-[2rem] tracking-[0.5em]"
          data-testid="gate-delivery-code"
        >
          {code.padEnd(4, '·')}
        </output>
        <Keypad value={code} onChange={setCode} maxLength={4} label={t('gate.daily.delivery.code')} />
        {errors.code && <p className="text-[var(--g-bad)]">{t(errors.code)}</p>}
      </div>
      <Field
        id="dl-collected-by"
        label={t('gate.daily.delivery.collectedBy')}
        value={name}
        onChange={setName}
        maxLength={120}
        error={errors.name ? t(errors.name) : null}
      />
      <ErrorNote error={error} />
      <div className="flex flex-wrap gap-[var(--g-gap)]">
        <button
          type="button"
          className="g-btn g-btn-primary min-w-[12rem]"
          disabled={busy || row.codeLocked}
          onClick={() => void submit()}
        >
          ✓ {t('gate.daily.delivery.handOver')}
        </button>
        <button type="button" className="g-btn min-w-[8rem]" onClick={onCancel}>
          {t('gate.visitor.cancel')}
        </button>
      </div>
    </section>
  );
}

const RETURN_REASONS: MessageKey[] = [
  'gate.daily.delivery.reason.refused',
  'gate.daily.delivery.reason.wrong',
  'gate.daily.delivery.reason.old',
];

export function ReturnPanel({
  row,
  onDone,
  onCancel,
}: {
  row: ParcelRow;
  onDone: (key: MessageKey) => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const resubmit = useResubmit();
  const actor = useActor();
  const [reason, setReason] = useState('');
  const [bad, setBad] = useState(false);
  const [error, setError] = useState<ShownError | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const text = reason.trim();
    if (text.length < 3 || text.length > 300) return setBad(true);
    setBad(false);
    setBusy(true);
    setError(null);
    try {
      const r = await resubmit.record('DELIVERY_RETURN', { reason: text }, { ...targetOf(row), ...actor });
      const o = outcome(r, 'gate.daily.delivery.returned');
      if ('error' in o) return setError(o.error);
      onDone(o.ok);
    } catch (err) {
      setError(thrown(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex min-w-0 flex-col gap-4" data-testid="gate-delivery-return">
      <h2 className="text-[1.5rem] font-bold">{t('gate.daily.delivery.returnTitle')}</h2>
      <ParcelHead row={row} />
      <div className="flex min-w-0 flex-wrap gap-[var(--g-gap)]">
        {RETURN_REASONS.map(k => (
          <button key={k} type="button" className="g-btn" onClick={() => setReason(t(k))}>
            {t(k)}
          </button>
        ))}
      </div>
      <Field
        id="dl-return-reason"
        label={t('gate.daily.delivery.reason')}
        value={reason}
        onChange={setReason}
        maxLength={300}
        multiline
        error={bad ? t('gate.daily.delivery.err.reason') : null}
      />
      <ErrorNote error={error} />
      <div className="flex flex-wrap gap-[var(--g-gap)]">
        <button
          type="button"
          className="g-btn g-btn-primary min-w-[12rem]"
          disabled={busy}
          onClick={() => void submit()}
        >
          ↩ {t('gate.daily.delivery.returnSave')}
        </button>
        <button type="button" className="g-btn min-w-[8rem]" onClick={onCancel}>
          {t('gate.visitor.cancel')}
        </button>
      </div>
    </section>
  );
}
