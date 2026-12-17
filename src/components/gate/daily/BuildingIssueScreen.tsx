'use client';
/**
 * F15 Building issue (spec 27 5.7, BE README 9.6, module 15): category, location, urgency, short note, photo. The
 * report is a lane B `BUILDING_ISSUE` item (outbox first, `Idempotency-Key` = `clientEventId`), so it works offline;
 * the photo waits in the media queue and is sent as `fileIds` (purpose `TICKET_PHOTO`). Categories are stored for
 * offline use. Location: this gate, a tower (from the flat list), or the 12-character code of a location QR sticker.
 * `SIMILAR_ISSUE_EXISTS` asks for a reason and sends a new report with `duplicateReason`.
 */
import { useMemo, useState } from 'react';
import { PERMISSIONS } from '@/constants/permissions';
import { useT, type MessageKey } from '@/lib/i18n';
import { gateDailyService } from '@/services/gate/daily.service';
import type { TicketCategory } from '@/types/helpdeskResident';
import { useDeviceFacts } from '../home/hooks';
import { failureOf } from '../visitors/errorText';
import { groupUnits } from '../visitors/flatPicker';
import { PhotoCapture } from '../visitors/PhotoCapture';
import { useUnits } from '../visitors/useUnits';
import { DailyScreen, ErrorNote, Field, SavedNote, SourceNote, type ShownError } from './DailyScreen';
import { dailyCodeKey } from './errorText';
import { useActor } from './hooks';
import { useCachedList } from './listCache';
import { useResubmit } from '@/lib/gate/resubmit';
import { ResendNote, resendOptions, useResendSource } from '../records/useResendSource';

type Urgency = 'NORMAL' | 'URGENT' | 'EMERGENCY';
type Where = { kind: 'gate'; id: number } | { kind: 'tower'; id: number; label: string } | { kind: 'qr' };

export function BuildingIssueScreen() {
  return (
    <DailyScreen
      titleKey="gate.daily.issue.title"
      feature="buildingIssues"
      perm={PERMISSIONS.gate.buildingIssues.create}
      testId="gate-issue"
    >
      <IssueBody />
    </DailyScreen>
  );
}

function IssueBody() {
  const { t } = useT();
  const resubmit = useResubmit();
  const actor = useActor();
  const device = useDeviceFacts();
  const { units } = useUnits();
  const cats = useCachedList<TicketCategory[]>('issueCategories', () => gateDailyService.issueCategories());
  // a tower is offered only when its BUILDING location node is known (building ids are not node ids)
  const nodes = useCachedList<Record<string, number>>('buildingNodes', () =>
    gateDailyService.buildingNodes(),
  );
  const nodeOf = nodes.data;
  const towers = useMemo(
    () =>
      nodeOf
        ? groupUnits(units)
            .filter(tw => tw.key !== 'none' && nodeOf[tw.key] !== undefined)
            .map(tw => ({ ...tw, nodeId: nodeOf[tw.key]! }))
        : [],
    [units, nodeOf],
  );
  const [cat, setCat] = useState<TicketCategory | null>(null);
  const [sub, setSub] = useState<number | null>(null);
  const [where, setWhere] = useState<Where | null>(null);
  const [qr, setQr] = useState('');
  const [urgency, setUrgency] = useState<Urgency>('NORMAL');
  const [description, setDescription] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [similar, setSimilar] = useState(false);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Partial<Record<'cat' | 'where' | 'reason', MessageKey>>>({});
  const [error, setError] = useState<ShownError | null>(null);
  const [done, setDone] = useState<{ key: MessageKey; ticketNo?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // BR-27-31: "Edit and resubmit" of a refused report opens this form prefilled. Category and tower wait for their
  // lists; a category or place that is gone stays empty for the guard to choose again.
  const resend = useResendSource('BUILDING_ISSUE');
  // set while rendering, once per piece: `<clientEventId>:fields|cat|tower`
  const [filled, setFilled] = useState<string[]>([]);
  const src = resend.source;
  if (src) {
    const id = src.clientEventId;
    const has = (k: string) => filled.includes(`${id}:${k}`);
    const p = src.payload ?? {};
    const str = (v: unknown) => (typeof v === 'string' ? v : '');
    const done: string[] = [];
    if (!has('fields')) {
      done.push('fields');
      if (p.urgency === 'NORMAL' || p.urgency === 'URGENT' || p.urgency === 'EMERGENCY')
        setUrgency(p.urgency);
      setDescription(str(p.description));
      if (str(p.duplicateReason)) {
        setSimilar(true);
        setReason(str(p.duplicateReason));
      }
      if (str(p.qrToken)) {
        setWhere({ kind: 'qr' });
        setQr(str(p.qrToken));
      } else if (p.affectedLevel !== 'BUILDING' && typeof p.locationNodeId === 'number')
        setWhere({ kind: 'gate', id: p.locationNodeId });
    }
    if (!has('cat') && cats.data) {
      done.push('cat');
      const c = cats.data.find(x => x.id === p.categoryId) ?? null;
      setCat(c);
      setSub(c && c.children.some(ch => ch.id === p.subCategoryId) ? (p.subCategoryId as number) : null);
    }
    if (!has('tower') && p.affectedLevel === 'BUILDING' && towers.length > 0) {
      done.push('tower');
      const tw = towers.find(x => x.nodeId === p.locationNodeId);
      if (tw)
        setWhere({
          kind: 'tower',
          id: tw.nodeId,
          label: tw.name ?? t('gate.visitor.flat.tower', { n: tw.index }),
        });
    }
    if (done.length) setFilled(f => [...f, ...done.map(k => `${id}:${k}`)]);
  }

  const reset = () => {
    setCat(null);
    setSub(null);
    setWhere(null);
    setQr('');
    setUrgency('NORMAL');
    setDescription('');
    setPhoto(null);
    setSimilar(false);
    setReason('');
  };

  const submit = async () => {
    const e: typeof errors = {};
    const qrToken = qr.trim().toUpperCase();
    if (!cat) e.cat = 'gate.daily.issue.err.category';
    if (!where || (where.kind === 'qr' && !/^[A-Z0-9]{12}$/.test(qrToken)))
      e.where = 'gate.daily.issue.err.where';
    if (similar && (reason.trim().length < 10 || reason.trim().length > 300))
      e.reason = 'gate.daily.issue.err.reason';
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const location =
        where!.kind === 'qr'
          ? { qrToken }
          : where!.kind === 'tower'
            ? { locationNodeId: where!.id, affectedLevel: 'BUILDING' }
            : { locationNodeId: where!.id };
      const r = await resubmit.record(
        'BUILDING_ISSUE',
        {
          ...location,
          categoryId: cat!.id,
          ...(sub ? { subCategoryId: sub } : {}),
          urgency,
          ...(description.trim() ? { description: description.trim() } : {}),
          ...(similar ? { duplicateReason: reason.trim() } : {}),
        },
        { ...(photo ? { photoLocalId: photo } : {}), ...actor, ...resendOptions(resend.source) },
      );
      resend.done();
      if (r.status === 'REJECTED') {
        const f = failureOf(r.error);
        if (f.code === 'SIMILAR_ISSUE_EXISTS') setSimilar(true);
        setError({ key: dailyCodeKey(f.code), requestId: f.requestId });
        return;
      }
      const ticketNo = (r.response as { ticketNo?: string } | undefined)?.ticketNo;
      setDone(
        r.status === 'PENDING' || r.status === 'HELD'
          ? { key: 'gate.queue.saved' }
          : { key: 'gate.daily.issue.reported', ticketNo },
      );
      reset();
    } catch (err) {
      const f = failureOf(err);
      setError({ key: dailyCodeKey(f.code), requestId: f.requestId });
    } finally {
      setBusy(false);
    }
  };

  const list = cats.data ?? [];
  return (
    <form
      className="flex min-w-0 flex-col gap-4"
      onSubmit={e => {
        e.preventDefault();
        void submit();
      }}
    >
      {resend.probe}
      <ResendNote source={resend.source} />
      {done &&
        (done.ticketNo ? (
          <p
            role="status"
            className="g-tone-ok rounded-2xl p-3 font-semibold"
            data-testid="gate-daily-notice"
          >
            ✓ {t('gate.daily.issue.reportedNo', { ticketNo: done.ticketNo })}
          </p>
        ) : (
          <SavedNote keyName={done.key} />
        ))}
      <section className="flex min-w-0 flex-col gap-2" aria-label={t('gate.daily.issue.category')}>
        <span className="text-[1.125rem] font-semibold">{t('gate.daily.issue.category')}</span>
        <SourceNote source={cats.source} at={cats.at} />
        <div className="grid min-w-0 grid-cols-2 gap-[var(--g-gap)] sm:grid-cols-3 md:grid-cols-4">
          {list.map(c => (
            <button
              key={c.id}
              type="button"
              aria-pressed={cat?.id === c.id}
              className={`g-btn min-w-0 break-words ${cat?.id === c.id ? 'g-tone-blue' : ''}`}
              onClick={() => {
                setCat(c);
                setSub(null);
              }}
            >
              {c.icon ? `${c.icon} ` : ''}
              {c.name}
            </button>
          ))}
        </div>
        {cat && cat.children.length > 0 && (
          <div className="flex min-w-0 flex-wrap gap-[var(--g-gap)]" aria-label={t('gate.daily.issue.sub')}>
            {cat.children.map(c => (
              <button
                key={c.id}
                type="button"
                aria-pressed={sub === c.id}
                className={`g-btn ${sub === c.id ? 'g-tone-blue' : ''}`}
                onClick={() => setSub(s => (s === c.id ? null : c.id))}
              >
                {c.name}
              </button>
            ))}
          </div>
        )}
        {errors.cat && <p className="text-[var(--g-bad)]">{t(errors.cat)}</p>}
      </section>

      <section className="flex min-w-0 flex-col gap-2" aria-label={t('gate.daily.issue.where')}>
        <span className="text-[1.125rem] font-semibold">{t('gate.daily.issue.where')}</span>
        <div className="grid min-w-0 grid-cols-2 gap-[var(--g-gap)] sm:grid-cols-3 md:grid-cols-4">
          {device?.gateId && (
            <button
              type="button"
              aria-pressed={where?.kind === 'gate'}
              className={`g-btn min-w-0 ${where?.kind === 'gate' ? 'g-tone-blue' : ''}`}
              onClick={() => setWhere({ kind: 'gate', id: device.gateId! })}
            >
              🚧 {device.gateName ?? t('gate.daily.issue.thisGate')}
            </button>
          )}
          {towers.map(tw => {
            const label = tw.name ?? t('gate.visitor.flat.tower', { n: tw.index });
            const on = where?.kind === 'tower' && where.id === tw.nodeId;
            return (
              <button
                key={tw.key}
                type="button"
                aria-pressed={on}
                className={`g-btn min-w-0 ${on ? 'g-tone-blue' : ''}`}
                onClick={() => setWhere({ kind: 'tower', id: tw.nodeId, label })}
              >
                🏢 {label}
              </button>
            );
          })}
          <button
            type="button"
            aria-pressed={where?.kind === 'qr'}
            className={`g-btn min-w-0 ${where?.kind === 'qr' ? 'g-tone-blue' : ''}`}
            onClick={() => setWhere({ kind: 'qr' })}
          >
            ⌗ {t('gate.daily.issue.qr')}
          </button>
        </div>
        {where?.kind === 'qr' && (
          <Field id="is-qr" label={t('gate.daily.issue.qrCode')} value={qr} onChange={setQr} maxLength={12} />
        )}
        {errors.where && <p className="text-[var(--g-bad)]">{t(errors.where)}</p>}
      </section>

      <section className="flex min-w-0 flex-col gap-2" aria-label={t('gate.daily.issue.urgency')}>
        <span className="text-[1.125rem] font-semibold">{t('gate.daily.issue.urgency')}</span>
        <div className="flex min-w-0 flex-wrap gap-[var(--g-gap)]">
          {(['NORMAL', 'URGENT', 'EMERGENCY'] as Urgency[]).map(u => (
            <button
              key={u}
              type="button"
              aria-pressed={urgency === u}
              className={`g-btn ${urgency === u ? (u === 'NORMAL' ? 'g-tone-blue' : 'g-tone-red') : ''}`}
              onClick={() => setUrgency(u)}
            >
              {t(`gate.daily.issue.urgency.${u}` as MessageKey)}
            </button>
          ))}
        </div>
      </section>

      <Field
        id="is-desc"
        label={`${t('gate.daily.issue.description')} ${t('gate.visitor.optional')}`}
        value={description}
        onChange={setDescription}
        maxLength={2000}
        multiline
      />
      <PhotoCapture photoLocalId={photo} onChange={setPhoto} required={false} purpose="TICKET_PHOTO" />
      {similar && (
        <Field
          id="is-reason"
          label={t('gate.daily.issue.reason')}
          value={reason}
          onChange={setReason}
          maxLength={300}
          multiline
          error={errors.reason ? t(errors.reason) : null}
        />
      )}
      <ErrorNote error={error} />
      <button type="submit" className="g-btn g-btn-primary w-full max-w-md" disabled={busy}>
        🛠 {similar ? t('gate.daily.issue.sendAnyway') : t('gate.daily.issue.send')}
      </button>
    </form>
  );
}
