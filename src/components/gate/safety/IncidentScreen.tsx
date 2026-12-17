'use client';
/**
 * Incident report (spec 27 F14; module 17 8.9; `features.incidents`): category and severity tiles, title,
 * description, when, where (this gate or a typed place), involved flats (flat picker, up to 10) and up to 5 photos
 * (media queue, `SECURITY_EVIDENCE`). Queued as `INCIDENT_CREATE` (sent at once when online). The 5.9 offers open
 * this form prefilled through `incidentDraft`.
 */
import { useEffect, useState } from 'react';
import { gateClock } from '@/lib/gate/clock';
import { useGateSession } from '@/lib/gate/GateProvider';
import { actorOptions } from '@/lib/gate/session/handover';
import { useT, type MessageKey } from '@/lib/i18n';
import type { BootstrapUnit, Severity } from '@/types/gate';
import { FlatPicker } from '@/components/gate/visitors/FlatPicker';
import { useUnits } from '@/components/gate/visitors/useUnits';
import { failureOf } from '@/components/gate/visitors/errorText';
import { useConsoleConfig, useDeviceFacts, useFeature } from '@/components/gate/home/hooks';
import { EvidencePhotos } from './EvidencePhotos';
import {
  INCIDENT_CATEGORIES,
  MAX_FLATS,
  MAX_PHOTOS,
  SEVERITIES,
  formFrom,
  incidentBody,
  incidentDraft,
  incidentErrors,
  type IncidentField,
  type IncidentForm,
} from './incident';
import { fromLocalInput, localInputValue, safetyErrKey } from './text';
import { HomeButton } from '../shell/GateLink';
import { useResubmit } from '@/lib/gate/resubmit';

const CATEGORY_ICON: Record<string, string> = {
  THEFT: '💰',
  TRESPASS: '🚷',
  FIGHT: '✊',
  DAMAGE: '🔨',
  FIRE: '🔥',
  MEDICAL: '✚',
  SUSPICIOUS_ACTIVITY: '👁',
  LOST_FOUND: '🔍',
  SAFETY_HAZARD: '⚠',
  OTHER: '…',
};
const SEVERITY_TONE: Record<Severity, string> = {
  LOW: 'g-tone-muted',
  MEDIUM: 'g-tone-blue',
  HIGH: 'g-tone-amber',
  CRITICAL: 'g-tone-red',
};

type Done = { key: MessageKey; tone: 'ok' | 'bad'; requestId?: string };

export function IncidentScreen() {
  const { t } = useT();
  const resubmit = useResubmit();
  const session = useGateSession();
  const feature = useFeature('incidents');
  const device = useDeviceFacts();
  const config = useConsoleConfig();
  const gateNodeId = config?.device.gateNodeId ?? device?.gateId ?? null;
  const gateName = config?.device.gateName ?? device?.gateName ?? null;
  const tz = device?.timezone ?? 'Asia/Kolkata';
  const { units } = useUnits();
  // a 5.9 offer hands over its body once (read here, cleared after mount)
  const [offer] = useState(() => incidentDraft.peek());
  const [form, setForm] = useState<IncidentForm>(() =>
    formFrom(offer, new Date(gateClock.now()).toISOString(), true),
  );
  const [prefilled, setPrefilled] = useState(!!offer);
  const [photos, setPhotos] = useState<string[]>([]);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);

  useEffect(() => incidentDraft.clear(), []);

  const errors = incidentErrors(form, gateClock.now(), !!gateNodeId);
  const show = (f: IncidentField) => touched && errors[f];
  const set = (patch: Partial<IncidentForm>) => setForm(f => ({ ...f, ...patch }));

  if (feature === false)
    return (
      <main className="mx-auto flex max-w-3xl flex-col gap-4 p-6" data-testid="gate-incident">
        <HomeButton />
        <p className="g-tone-muted rounded-xl p-4">{t('gate.safety.incident.notInPlan')}</p>
      </main>
    );

  const submit = async () => {
    setTouched(true);
    if (Object.keys(incidentErrors(form, gateClock.now(), !!gateNodeId)).length > 0) return;
    setBusy(true);
    setDone(null);
    try {
      const body = incidentBody(form, gateNodeId);
      const r = await resubmit.record('INCIDENT_CREATE', body, {
        ...(photos[0] ? { photoLocalId: photos[0], morePhotoLocalIds: photos.slice(1) } : {}),
        ...actorOptions(session),
      });
      if (r.status === 'REJECTED' || r.status === 'EXPIRED')
        setDone({ key: safetyErrKey(r.error?.code), tone: 'bad', requestId: r.error?.requestId });
      else {
        setDone({
          key:
            r.status === 'APPLIED' || r.status === 'CONFLICT'
              ? 'gate.safety.incident.sent'
              : 'gate.queue.saved',
          tone: 'ok',
        });
        setForm(formFrom(null, new Date(gateClock.now()).toISOString(), !!gateNodeId));
        setPhotos([]);
        setTouched(false);
        setPrefilled(false);
      }
    } catch (e) {
      setDone({ key: safetyErrKey(failureOf(e).code), tone: 'bad' });
    } finally {
      setBusy(false);
    }
  };

  const picked = form.unitIds.map(id => units.find(u => u.id === id)).filter((u): u is BootstrapUnit => !!u);
  const errText = (f: IncidentField) =>
    errors[f] ? t(`gate.safety.incident.err.${errors[f]}` as MessageKey) : '';

  return (
    <main
      className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-5 p-4 md:p-6"
      data-testid="gate-incident"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <HomeButton />
        <h1 className="text-[1.75rem] font-bold">{t('gate.safety.incident.title')}</h1>
      </div>
      {prefilled && (
        <p role="status" className="g-tone-blue rounded-xl p-3 font-semibold">
          i {t('gate.safety.incident.prefilled')}
        </p>
      )}
      {done && (
        <div
          role={done.tone === 'bad' ? 'alert' : 'status'}
          className={`${done.tone === 'bad' ? 'g-tone-red' : 'g-tone-ok'} rounded-xl p-3`}
        >
          <p className="text-[1.125rem] font-semibold">
            {done.tone === 'bad' ? '! ' : '✓ '}
            {t(done.key)}
          </p>
          {done.requestId && (
            <p className="text-[0.8rem]">{t('gate.error.requestId', { id: done.requestId })}</p>
          )}
        </div>
      )}
      <form
        className="flex min-w-0 flex-col gap-5"
        noValidate
        onSubmit={e => {
          e.preventDefault();
          void submit();
        }}
      >
        <fieldset className="min-w-0">
          <legend className="mb-2 text-[1.125rem] font-semibold">{t('gate.safety.incident.category')}</legend>
          <div className="grid grid-cols-2 gap-[var(--g-gap)] md:grid-cols-5">
            {INCIDENT_CATEGORIES.map(c => (
              <button
                key={c}
                type="button"
                aria-pressed={form.category === c}
                className={`g-btn min-w-0 flex-col !py-2 ${form.category === c ? 'g-btn-primary' : ''}`}
                onClick={() => set({ category: c })}
              >
                <span aria-hidden="true" className="text-[1.5rem]">
                  {CATEGORY_ICON[c]}
                </span>
                <span>
                  {form.category === c ? '✓ ' : ''}
                  {t(`gate.safety.incident.cat.${c}` as MessageKey)}
                </span>
              </button>
            ))}
          </div>
          {show('category') && <FieldError text={errText('category')} />}
        </fieldset>

        <fieldset className="min-w-0">
          <legend className="mb-2 text-[1.125rem] font-semibold">{t('gate.safety.incident.severity')}</legend>
          <div className="grid grid-cols-2 gap-[var(--g-gap)] md:grid-cols-4">
            {SEVERITIES.map(s => (
              <button
                key={s}
                type="button"
                aria-pressed={form.severity === s}
                className={`g-btn min-w-0 ${form.severity === s ? `${SEVERITY_TONE[s]} !border-[3px]` : ''}`}
                onClick={() => set({ severity: s })}
              >
                {form.severity === s ? '✓ ' : ''}
                {t(`gate.safety.incident.sev.${s}` as MessageKey)}
              </button>
            ))}
          </div>
        </fieldset>

        <label className="flex min-w-0 flex-col gap-1">
          <span className="font-semibold">{t('gate.safety.incident.titleLabel')}</span>
          <input
            value={form.title}
            maxLength={150}
            onChange={e => set({ title: e.target.value })}
            aria-invalid={!!show('title')}
            className="min-h-[3.5rem] rounded-xl border px-3 text-[1.125rem]"
          />
          {show('title') && <FieldError text={errText('title')} />}
        </label>

        <label className="flex min-w-0 flex-col gap-1">
          <span className="font-semibold">{t('gate.safety.incident.description')}</span>
          <textarea
            value={form.description}
            maxLength={4000}
            rows={4}
            onChange={e => set({ description: e.target.value })}
            aria-invalid={!!show('description')}
            className="min-h-[7rem] rounded-xl border p-3 text-[1.125rem]"
          />
          {show('description') && <FieldError text={errText('description')} />}
        </label>

        <label className="flex min-w-0 flex-col gap-1">
          <span className="font-semibold">{t('gate.safety.incident.when')}</span>
          <input
            type="datetime-local"
            value={form.occurredAt ? localInputValue(Date.parse(form.occurredAt), tz) : ''}
            onChange={e => set({ occurredAt: fromLocalInput(e.target.value, tz) })}
            aria-invalid={!!show('occurredAt')}
            className="min-h-[3.5rem] w-full max-w-sm rounded-xl border px-3 text-[1.125rem]"
          />
          {show('occurredAt') && <FieldError text={errText('occurredAt')} />}
        </label>

        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="mb-2 text-[1.125rem] font-semibold">{t('gate.safety.incident.where')}</legend>
          <div className="grid grid-cols-2 gap-[var(--g-gap)]">
            {gateNodeId !== null && (
              <button
                type="button"
                aria-pressed={form.atGate}
                className={`g-btn min-w-0 ${form.atGate ? 'g-btn-primary' : ''}`}
                onClick={() => set({ atGate: true })}
              >
                {form.atGate ? '✓ ' : ''}
                {t('gate.safety.incident.atGate', { gate: gateName ?? '' })}
              </button>
            )}
            <button
              type="button"
              aria-pressed={!form.atGate || gateNodeId === null}
              className={`g-btn min-w-0 ${!form.atGate || gateNodeId === null ? 'g-btn-primary' : ''}`}
              onClick={() => set({ atGate: false })}
            >
              {!form.atGate || gateNodeId === null ? '✓ ' : ''}
              {t('gate.safety.incident.elsewhere')}
            </button>
          </div>
          {(!form.atGate || gateNodeId === null) && (
            <label className="flex flex-col gap-1">
              <span>{t('gate.safety.incident.place')}</span>
              <input
                value={form.locationText}
                maxLength={150}
                onChange={e => set({ locationText: e.target.value })}
                aria-invalid={!!show('location')}
                className="min-h-[3.5rem] rounded-xl border px-3 text-[1.125rem]"
              />
            </label>
          )}
          {show('location') && <FieldError text={errText('location')} />}
        </fieldset>

        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="mb-2 text-[1.125rem] font-semibold">
            {t('gate.safety.incident.flats', { n: form.unitIds.length, max: MAX_FLATS })}
          </legend>
          {picked.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {picked.map(u => (
                <li key={u.id}>
                  <button
                    type="button"
                    className="g-btn"
                    aria-label={t('gate.safety.incident.removeFlat', { flat: u.label })}
                    onClick={() => set({ unitIds: form.unitIds.filter(x => x !== u.id) })}
                  >
                    {u.label} ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
          {form.unitIds.length < MAX_FLATS && (
            <FlatPicker
              units={units.filter(u => !form.unitIds.includes(u.id))}
              value={null}
              onChange={u => u && set({ unitIds: [...form.unitIds, u.id] })}
            />
          )}
        </fieldset>

        <fieldset className="min-w-0">
          <legend className="mb-2 text-[1.125rem] font-semibold">{t('gate.safety.incident.photos')}</legend>
          <EvidencePhotos ids={photos} onChange={setPhotos} max={MAX_PHOTOS} />
        </fieldset>

        <button
          type="submit"
          className="g-btn g-btn-primary"
          disabled={busy}
          data-testid="gate-incident-send"
        >
          {t('gate.safety.incident.send')}
        </button>
      </form>
    </main>
  );
}

function FieldError({ text }: { text: string }) {
  return (
    <p role="alert" className="font-semibold text-[var(--g-bad)]">
      ! {text}
    </p>
  );
}
