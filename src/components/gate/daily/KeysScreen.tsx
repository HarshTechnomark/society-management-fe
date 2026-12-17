'use client';
/**
 * F19 Keys and Access Cards (spec 27 11.2, BE README 9.10, module 17). Keys out (server list or its stored copy,
 * plus issues not sent yet), issue a key and take it back through the engine (`KEY_ISSUE`, `KEY_RETURN` with
 * `targetClientEventId` for a key issued offline), and the access-card lookup (online only, never cached).
 */
import { useMemo, useState } from 'react';
import { PERMISSIONS } from '@/constants/permissions';
import { useT, type MessageKey } from '@/lib/i18n';
import { gateDailyService } from '@/services/gate/daily.service';
import type { BootstrapUnit } from '@/types/gate';
import { useGatePermission, useOnline } from '../home/hooks';
import { failureOf } from '../visitors/errorText';
import { FlatPicker } from '../visitors/FlatPicker';
import { maskMobile, normaliseMobile } from '../visitors/normalise';
import { useUnits } from '../visitors/useUnits';
import {
  DailyScreen,
  ErrorNote,
  Field,
  Row,
  SavedNote,
  SourceNote,
  Tabs,
  useClock,
  type ShownError,
} from './DailyScreen';
import { dailyCodeKey } from './errorText';
import { correctedNow, useActor, useOutbox } from './hooks';
import { useCachedList } from './listCache';
import { dueBackAt, mergeKeys, normaliseKeyTag, validName, type KeyRow } from './rules';
import type { AccessCard, KeyEntry, KeyToType } from './types';
import { useResubmit } from '@/lib/gate/resubmit';

const P = PERMISSIONS.gate.visitors;

/** Module 17 card statuses (`CARD_STATUSES`); only ISSUED opens the gates. */
const CARD_STATUSES = ['PENDING_DEPOSIT', 'ISSUED', 'RETURNED', 'LOST', 'BLOCKED', 'CANCELLED'] as const;
export function cardStatusText(status: string, t: (k: MessageKey) => string): string {
  const known = (CARD_STATUSES as readonly string[]).includes(status);
  const label = known
    ? t(`gate.daily.keys.cardStatus.${status}` as MessageKey)
    : t('gate.daily.keys.cardInactive');
  return `${status === 'ISSUED' ? '✓' : '⚠'} ${label}`;
}
type Tab = 'out' | 'issue' | 'card';
const TO_TYPES: KeyToType[] = ['RESIDENT', 'STAFF', 'VENDOR', 'GUARD', 'OTHER'];
const DUE_HOURS = [1, 4, 8, 24];

export function KeysScreen() {
  return (
    <DailyScreen titleKey="gate.daily.keys.title" feature="keysAndCards" perm={P.view} testId="gate-keys">
      <KeysBody />
    </DailyScreen>
  );
}

const shown = (e: unknown): ShownError => {
  const f = failureOf(e);
  return { key: dailyCodeKey(f.code), requestId: f.requestId };
};

function KeysBody() {
  const { t } = useT();
  const canEdit = useGatePermission(P.edit);
  const [tab, setTab] = useState<Tab>('out');
  const [notice, setNotice] = useState<MessageKey | null>(null);
  const outbox = useOutbox();
  const list = useCachedList<KeyEntry[]>('keysOut', () => gateDailyService.keys().then(r => r.data));
  const rows = useMemo(
    () => mergeKeys({ server: list.data ?? [], outbox: outbox.items, now: correctedNow() }),
    [list.data, outbox.items],
  );
  const done = (key: MessageKey) => {
    setNotice(key);
    setTab('out');
    outbox.refresh();
    void list.reload();
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Tabs
        label={t('gate.daily.keys.title')}
        value={tab}
        onChange={k => {
          setNotice(null);
          setTab(k);
        }}
        tabs={[
          { key: 'out', label: t('gate.daily.keys.out', { count: rows.length }) },
          ...(canEdit ? [{ key: 'issue' as const, label: t('gate.daily.keys.issue') }] : []),
          { key: 'card', label: t('gate.daily.keys.card') },
        ]}
      />
      {notice && <SavedNote keyName={notice} />}
      {tab === 'issue' && canEdit ? (
        <IssueForm onDone={done} />
      ) : tab === 'card' ? (
        <CardLookup />
      ) : (
        <>
          <SourceNote source={list.source} at={list.at} />
          <ErrorNote
            error={
              list.error ? { key: dailyCodeKey(list.error.code), requestId: list.error.requestId } : null
            }
          />
          {list.source === 'loading' ? (
            <p>{t('gate.daily.loading')}</p>
          ) : rows.length === 0 ? (
            <p data-testid="gate-keys-empty">{t('gate.daily.keys.empty')}</p>
          ) : (
            <ul className="flex min-w-0 flex-col gap-[var(--g-gap)]" aria-label={t('gate.daily.keys.title')}>
              {rows.map(r => (
                <KeyItem key={r.key} row={r} canEdit={canEdit} onDone={done} />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function KeyItem({
  row,
  canEdit,
  onDone,
}: {
  row: KeyRow;
  canEdit: boolean;
  onDone: (k: MessageKey) => void;
}) {
  const { t } = useT();
  const resubmit = useResubmit();
  const actor = useActor();
  const time = useClock(true);
  const [error, setError] = useState<ShownError | null>(null);
  const [busy, setBusy] = useState(false);
  const back = async () => {
    setBusy(true);
    setError(null);
    try {
      const target = row.id !== null ? { targetId: row.id } : { targetClientEventId: row.clientEventId! };
      const r = await resubmit.record('KEY_RETURN', {}, { ...target, ...actor });
      if (r.status === 'REJECTED') return setError(shown(r.error));
      onDone(r.status === 'PENDING' || r.status === 'HELD' ? 'gate.queue.saved' : 'gate.daily.keys.returned');
    } catch (e) {
      setError(shown(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Row testId="gate-key-row">
      <div className="min-w-0 flex-1 basis-[12rem]">
        <p className="text-[1.25rem] font-semibold break-words">
          🔑 {row.keyLabel} · {row.keyTag}
        </p>
        <p className="text-[var(--g-muted)] break-words">
          {row.issuedToName}
          {row.unitLabel && ` · ${row.unitLabel}`}
          {row.issuedToMobile && ` · ${maskMobile(row.issuedToMobile) ?? row.issuedToMobile}`}
          {' · '}
          {t('gate.daily.keys.due', { time: time(row.dueBackAt) })}
        </p>
      </div>
      {row.overdue && <span className="g-chip g-tone-red">⏰ {t('gate.daily.keys.overdue')}</span>}
      {row.local && <span className="g-chip g-tone-amber">◷ {t('gate.inside.notSent')}</span>}
      {canEdit && (
        <button
          type="button"
          className="g-btn min-w-[8rem]"
          disabled={busy}
          aria-label={t('gate.daily.keys.returnOne', { key: row.keyLabel })}
          onClick={() => void back()}
        >
          ↩ {t('gate.daily.keys.return')}
        </button>
      )}
      <ErrorNote error={error} />
    </Row>
  );
}

function IssueForm({ onDone }: { onDone: (k: MessageKey) => void }) {
  const { t } = useT();
  const resubmit = useResubmit();
  const actor = useActor();
  const { units } = useUnits();
  const [label, setLabel] = useState('');
  const [tag, setTag] = useState('');
  const [toType, setToType] = useState<KeyToType>('RESIDENT');
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [unit, setUnit] = useState<BootstrapUnit | null>(null);
  const [purpose, setPurpose] = useState('');
  const [hours, setHours] = useState(4);
  const [errors, setErrors] = useState<
    Partial<Record<'label' | 'tag' | 'name' | 'mobile' | 'unit' | 'purpose', MessageKey>>
  >({});
  const [error, setError] = useState<ShownError | null>(null);
  const [busy, setBusy] = useState(false);
  const withMobile = toType === 'VENDOR' || toType === 'OTHER';

  const submit = async () => {
    const e: typeof errors = {};
    const keyTag = normaliseKeyTag(tag);
    const m = mobile.trim() ? normaliseMobile(mobile) : null;
    if (!validName(label, 2, 60)) e.label = 'gate.daily.keys.err.label';
    if (!keyTag) e.tag = 'gate.daily.keys.err.tag';
    if (!validName(name)) e.name = 'gate.daily.keys.err.name';
    // module 17: a vendor or other person needs a mobile number; a resident needs the flat
    if (withMobile && !mobile.trim()) e.mobile = 'gate.daily.keys.err.mobile';
    else if (withMobile && !m) e.mobile = 'gate.visitor.err.mobile';
    if (toType === 'RESIDENT' && !unit) e.unit = 'gate.daily.delivery.err.flat';
    if (!validName(purpose, 3, 200)) e.purpose = 'gate.daily.keys.err.purpose';
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    setError(null);
    try {
      const r = await resubmit.record(
        'KEY_ISSUE',
        {
          clientEventId: '',
          keyLabel: label.trim(),
          keyTag: keyTag!,
          issuedToType: toType,
          issuedToName: name.trim(),
          ...(withMobile && m ? { issuedToMobile: m } : {}),
          ...(toType === 'RESIDENT' && unit ? { unitId: unit.id } : {}),
          purpose: purpose.trim(),
          dueBackAt: dueBackAt(correctedNow(), hours),
        },
        { ...actor },
      );
      if (r.status === 'REJECTED') return setError(shown(r.error));
      onDone(r.status === 'PENDING' || r.status === 'HELD' ? 'gate.queue.saved' : 'gate.daily.keys.issued');
    } catch (err) {
      setError(shown(err));
    } finally {
      setBusy(false);
    }
  };

  const err = (k: keyof typeof errors) => (errors[k] ? t(errors[k]!) : null);
  return (
    <form
      className="flex min-w-0 flex-col gap-4"
      data-testid="gate-key-issue"
      onSubmit={e => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2">
        <Field
          id="k-label"
          label={t('gate.daily.keys.label')}
          value={label}
          onChange={setLabel}
          maxLength={60}
          error={err('label')}
        />
        <Field
          id="k-tag"
          label={t('gate.daily.keys.tag')}
          value={tag}
          onChange={setTag}
          maxLength={20}
          error={err('tag')}
        />
      </div>
      <section className="flex min-w-0 flex-col gap-2" aria-label={t('gate.daily.keys.toType')}>
        <span className="text-[1.125rem] font-semibold">{t('gate.daily.keys.toType')}</span>
        <div className="grid min-w-0 grid-cols-2 gap-[var(--g-gap)] sm:grid-cols-5">
          {TO_TYPES.map(k => (
            <button
              key={k}
              type="button"
              aria-pressed={toType === k}
              className={`g-btn min-w-0 ${toType === k ? 'g-tone-blue' : ''}`}
              onClick={() => setToType(k)}
            >
              {t(`gate.daily.keys.to.${k}` as MessageKey)}
            </button>
          ))}
        </div>
      </section>
      <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2">
        <Field
          id="k-name"
          label={t('gate.daily.keys.name')}
          value={name}
          onChange={setName}
          maxLength={120}
          error={err('name')}
        />
        {withMobile && (
          <Field
            id="k-mobile"
            label={t('gate.daily.keys.mobile')}
            value={mobile}
            onChange={setMobile}
            inputMode="tel"
            maxLength={14}
            error={err('mobile')}
          />
        )}
      </div>
      {toType === 'RESIDENT' && (
        <section className="flex min-w-0 flex-col gap-2" aria-label={t('gate.visitor.flat.label')}>
          <span className="text-[1.125rem] font-semibold">{t('gate.visitor.flat.label')}</span>
          <FlatPicker units={units} value={unit?.id ?? null} onChange={setUnit} />
          {errors.unit && <p className="text-[var(--g-bad)]">{t(errors.unit)}</p>}
        </section>
      )}
      <Field
        id="k-purpose"
        label={t('gate.daily.keys.purpose')}
        value={purpose}
        onChange={setPurpose}
        maxLength={200}
        error={err('purpose')}
      />
      <section className="flex min-w-0 flex-col gap-2" aria-label={t('gate.daily.keys.dueIn')}>
        <span className="text-[1.125rem] font-semibold">{t('gate.daily.keys.dueIn')}</span>
        <div className="flex min-w-0 flex-wrap gap-[var(--g-gap)]">
          {DUE_HOURS.map(h => (
            <button
              key={h}
              type="button"
              aria-pressed={hours === h}
              className={`g-btn ${hours === h ? 'g-tone-blue' : ''}`}
              onClick={() => setHours(h)}
            >
              {t('gate.visitor.parking.hours', { hours: h })}
            </button>
          ))}
        </div>
      </section>
      <ErrorNote error={error} />
      <button type="submit" className="g-btn g-btn-primary w-full max-w-md" disabled={busy}>
        🔑 {t('gate.daily.keys.issueSave')}
      </button>
    </form>
  );
}

function CardLookup() {
  const { t } = useT();
  const online = useOnline();
  const time = useClock(true);
  const [no, setNo] = useState('');
  const [card, setCard] = useState<AccessCard | null>(null);
  const [error, setError] = useState<ShownError | null>(null);
  const [busy, setBusy] = useState(false);
  const find = async () => {
    const v = no.trim().toUpperCase();
    if (v.length < 3 || v.length > 32) return setError({ key: 'gate.daily.keys.err.card' });
    setBusy(true);
    setError(null);
    setCard(null);
    try {
      setCard(await gateDailyService.accessCard({ cardNumber: v }));
    } catch (e) {
      setError(shown(e));
    } finally {
      setBusy(false);
    }
  };
  if (!online)
    return (
      <p role="status" className="g-tone-amber rounded-2xl p-4" data-testid="gate-daily-online-only">
        ⚠ {t('gate.daily.onlineOnly')}
      </p>
    );
  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="gate-card-lookup">
      <Field id="k-card" label={t('gate.daily.keys.cardNumber')} value={no} onChange={setNo} maxLength={32} />
      <button
        type="button"
        className="g-btn g-btn-primary max-w-md"
        disabled={busy}
        onClick={() => void find()}
      >
        {t('gate.daily.keys.find')}
      </button>
      <ErrorNote error={error} />
      {card && (
        <article
          className="flex min-w-0 flex-col gap-1 rounded-2xl g-tone-muted p-4"
          data-testid="gate-card-result"
        >
          <p className="text-[1.25rem] font-semibold break-words">
            💳 {card.cardNumber} · {card.holderName ?? '–'}
          </p>
          <p className="break-words">
            {card.unitLabel ?? '–'} · {cardStatusText(card.status, t)}
            {card.validUntil && ` · ${t('gate.daily.keys.validUntil', { time: time(card.validUntil) })}`}
          </p>
          {card.zones.length > 0 && <p className="break-words">{card.zones.map(z => z.name).join(', ')}</p>}
        </article>
      )}
    </div>
  );
}
