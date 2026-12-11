'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { cx } from '@/components/ui/cx';
import { PERMISSIONS } from '@/constants/permissions';
import { usePermission } from '@/hooks/usePermission';
import { useT, type MessageKey } from '@/lib/i18n';
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import { useAppConfig } from '@/lib/resident/appConfig';
import { useOnline } from '@/lib/resident/online';
import { residentHref } from '@/lib/resident/routes';
import { useActiveUnit } from '@/lib/resident/units';
import { residentVisitorsService as svc } from '@/services/residentVisitors.service';
import { WEEKDAYS } from '@/services/visitorsMappers';
import type { MyPassInput, PassSecrets } from '@/types/residentVisitors';
import type { VisitorType, Weekday } from '@/types/visitors';
import { Empty, NeedsInternet, Skeleton } from '../states/States';
import { errorText } from '../states/errorKey';
import { PassCode, dateText, nextQuarter, sharePass, useSocietyZone, validityText } from './common';

const TYPES: VisitorType[] = ['GUEST', 'DELIVERY', 'CAB', 'SERVICE', 'OTHER'];

export interface PassDraft {
  visitorName: string;
  visitorMobile: string;
  visitorType: VisitorType;
  passType: 'ONE_TIME' | 'RECURRING';
  date: string;
  time: string;
  hours: string;
  guestCount: string;
  vehicleNumber: string;
  purpose: string;
  days: Weekday[];
  windowStart: string;
  windowEnd: string;
  startDate: string;
  endDate: string;
  sendToVisitor: boolean;
}

export const passDraftKey = (unitId: number) => `sa_pass_draft_${unitId}`;

export function emptyDraft(now = new Date()): PassDraft {
  const q = nextQuarter(now);
  const today = todayIST(now);
  return {
    visitorName: '',
    visitorMobile: '',
    visitorType: 'GUEST',
    passType: 'ONE_TIME',
    date: q.date,
    time: q.time,
    hours: '2',
    guestCount: '1',
    vehicleNumber: '',
    purpose: '',
    days: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
    windowStart: '07:00',
    windowEnd: '10:00',
    startDate: today,
    endDate: addDaysIST(today, 30),
    sendToVisitor: true,
  };
}

/** Field errors as message keys; empty when the draft can be sent. */
export function draftErrors(d: PassDraft): Record<string, MessageKey> {
  const e: Record<string, MessageKey> = {};
  if (d.visitorName.trim().length < 2) e.visitorName = 'visitors.new.err.name';
  if (d.visitorMobile && !/^[6-9]\d{9}$/.test(d.visitorMobile.replace(/\D/g, '').slice(-10)))
    e.visitorMobile = 'visitors.new.err.mobile';
  const g = Number(d.guestCount);
  if (!Number.isInteger(g) || g < 1 || g > 200) e.guestCount = 'visitors.new.err.guests';
  if (d.passType === 'ONE_TIME') {
    const h = Number(d.hours);
    if (!d.date || !d.time) e.date = 'visitors.new.err.when';
    else if (Date.parse(`${d.date}T${d.time}`) + (h || 0) * 3_600_000 <= Date.now())
      e.date = 'visitors.new.err.past';
    if (!(h > 0 && h <= 24)) e.hours = 'visitors.new.err.hours';
  } else {
    if (d.days.length === 0) e.days = 'visitors.new.err.days';
    if (!d.windowStart || !d.windowEnd || d.windowEnd <= d.windowStart) e.window = 'visitors.new.err.window';
    if (!d.startDate || !d.endDate || d.endDate < d.startDate) e.endDate = 'visitors.new.err.dates';
  }
  return e;
}

/** The `POST /me/visitor-passes` body of a draft. Vehicle numbers go in the guard note (module 17 has no pass field). */
export function passBody(d: PassDraft, unitId: number): MyPassInput {
  const mobile = d.visitorMobile.replace(/\D/g, '').slice(-10);
  const base: MyPassInput = {
    passType: d.passType,
    unitId,
    visitorType: d.visitorType,
    visitorName: d.visitorName.trim(),
    guestCount: Number(d.guestCount) || 1,
    ...(mobile ? { visitorMobile: mobile, sendToVisitor: d.sendToVisitor } : {}),
    ...(d.purpose.trim() ? { purpose: d.purpose.trim() } : {}),
    ...(d.vehicleNumber.trim() ? { noteForGuard: `Vehicle ${d.vehicleNumber.trim().toUpperCase()}` } : {}),
  };
  if (d.passType === 'ONE_TIME') {
    const from = new Date(`${d.date}T${d.time}`);
    const until = new Date(from.getTime() + Number(d.hours) * 3_600_000);
    return { ...base, validFrom: from.toISOString(), validUntil: until.toISOString(), maxEntries: 1 };
  }
  return {
    ...base,
    daysOfWeek: WEEKDAYS.filter(w => d.days.includes(w)),
    windowStart: d.windowStart,
    windowEnd: d.windowEnd,
    startDate: d.startDate,
    endDate: d.endDate,
  };
}

const newKey = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `k-${Date.now()}-${Math.random().toString(36).slice(2)}`;

interface ContactsApi {
  select: (props: string[], opts?: { multiple?: boolean }) => Promise<{ name?: string[]; tel?: string[] }[]>;
}
const contacts = (): ContactsApi | null =>
  typeof navigator !== 'undefined' && 'contacts' in navigator
    ? ((navigator as unknown as { contacts: ContactsApi }).contacts ?? null)
    : null;

/** Visitors › Passes › Invite a guest (spec 11.7): create, then the code and QR with Share. */
export function NewPassScreen() {
  const { t } = useT();
  const { config } = useAppConfig();
  const canCreate = usePermission(PERMISSIONS.resident.visitors.create);
  const { activeUnitId, activeUnit, loading } = useActiveUnit();
  const [created, setCreated] = useState<PassSecrets | null>(null);

  let body;
  if (!config || (loading && !activeUnitId)) body = <Skeleton lines={6} card />;
  else if (!config.features.passes || !canCreate)
    body = <Empty title={t('visitors.unavailable')} text={t('visitors.unavailableText')} />;
  else if (!activeUnitId) body = <Empty title={t('shell.flat.none')} />;
  else if (created)
    body = <Created pass={created} society={config.society?.name ?? ''} onAnother={() => setCreated(null)} />;
  else
    body = (
      <PassForm
        key={activeUnitId}
        unitId={activeUnitId}
        unitLabel={activeUnit?.label ?? ''}
        recurring={!!config.features.recurringPasses}
        onCreated={setCreated}
      />
    );
  return (
    <Page>
      <PageHead title={t('visitors.new.title')} sub={t('visitors.new.sub')} />
      {body}
    </Page>
  );
}

function PassForm({
  unitId,
  unitLabel,
  recurring,
  onCreated,
}: {
  unitId: number;
  unitLabel: string;
  recurring: boolean;
  onCreated: (p: PassSecrets) => void;
}) {
  const { t } = useT();
  const online = useOnline();
  const [d, setD] = useState<PassDraft>(() => {
    try {
      const raw = localStorage.getItem(passDraftKey(unitId));
      if (raw) return { ...emptyDraft(), ...(JSON.parse(raw) as Partial<PassDraft>) };
    } catch {
      /* ignore */
    }
    return emptyDraft();
  });
  const [errors, setErrors] = useState<Record<string, MessageKey>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // one Idempotency-Key per intent: a retry of the same draft reuses it (BR-25-21)
  const intent = useRef<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(passDraftKey(unitId), JSON.stringify(d));
    } catch {
      /* ignore */
    }
  }, [d, unitId]);

  const set = <K extends keyof PassDraft>(k: K, v: PassDraft[K]) => {
    intent.current = null;
    setD(x => ({ ...x, [k]: v }));
  };
  const pick = async () => {
    const api = contacts();
    if (!api) return;
    try {
      const [c] = await api.select(['name', 'tel'], { multiple: false });
      if (c?.name?.[0]) set('visitorName', c.name[0]);
      if (c?.tel?.[0]) set('visitorMobile', c.tel[0].replace(/\D/g, '').slice(-10));
    } catch {
      /* closed */
    }
  };

  const submit = async () => {
    const e = draftErrors(d);
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    setProblem(null);
    intent.current ??= newKey();
    try {
      const p = await svc.createPass(passBody(d, unitId), intent.current);
      try {
        localStorage.removeItem(passDraftKey(unitId));
      } catch {
        /* ignore */
      }
      onCreated(p);
    } catch (err) {
      setProblem(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const err = (k: string) => (errors[k] ? t(errors[k]) : null);

  return (
    <Card title={unitLabel}>
      {problem && (
        <Alert tone="bad" className="mb-3">
          {problem}
        </Alert>
      )}
      <div className="grid gap-x-4 min-[700px]:grid-cols-2">
        <Input
          label={t('visitors.new.name')}
          value={d.visitorName}
          maxLength={120}
          autoComplete="off"
          onChange={e => set('visitorName', e.target.value)}
          error={err('visitorName')}
        />
        <Input
          label={t('visitors.new.mobile')}
          inputMode="tel"
          value={d.visitorMobile}
          onChange={e => set('visitorMobile', e.target.value)}
          error={err('visitorMobile')}
          hint={t('visitors.new.mobileHint')}
          trailing={
            contacts() ? (
              <button type="button" className="px-2 text-[13px] font-semibold underline" onClick={pick}>
                {t('visitors.new.contacts')}
              </button>
            ) : undefined
          }
        />
        <Select
          label={t('visitors.new.type')}
          value={d.visitorType}
          onChange={e => set('visitorType', e.target.value as VisitorType)}
          options={TYPES.map(v => ({ value: v, label: t('visitors.type', { type: v }) }))}
        />
        <Input
          label={t('visitors.new.guests')}
          inputMode="numeric"
          value={d.guestCount}
          onChange={e => set('guestCount', e.target.value)}
          error={err('guestCount')}
        />
        <Input
          label={t('visitors.new.vehicle')}
          value={d.vehicleNumber}
          maxLength={15}
          onChange={e => set('vehicleNumber', e.target.value)}
        />
        <Input
          label={t('visitors.new.purpose')}
          value={d.purpose}
          maxLength={120}
          onChange={e => set('purpose', e.target.value)}
        />
      </div>

      {recurring && (
        <fieldset className="mb-3">
          <legend className="mb-1.5 text-[13.5px] font-semibold">{t('visitors.new.kind')}</legend>
          <div className="flex gap-1.5">
            {(['ONE_TIME', 'RECURRING'] as const).map(k => (
              <button
                key={k}
                type="button"
                aria-pressed={d.passType === k}
                onClick={() => set('passType', k)}
                className={cx(
                  'rounded-full px-3.5 py-1.5 text-[13.5px] font-semibold',
                  d.passType === k ? 'bg-navy text-[#FDF8EE]' : 'bg-white/60 text-ink-2',
                )}
              >
                {t(k === 'ONE_TIME' ? 'visitors.pass.oneTime' : 'visitors.pass.recurring')}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {d.passType === 'ONE_TIME' ? (
        <div className="grid gap-x-4 min-[700px]:grid-cols-3">
          <Input
            label={t('visitors.new.date')}
            type="date"
            min={todayIST()}
            value={d.date}
            onChange={e => set('date', e.target.value)}
            error={err('date')}
          />
          <Input
            label={t('visitors.new.time')}
            type="time"
            value={d.time}
            onChange={e => set('time', e.target.value)}
          />
          <Input
            label={t('visitors.new.hours')}
            inputMode="numeric"
            value={d.hours}
            onChange={e => set('hours', e.target.value)}
            error={err('hours')}
          />
        </div>
      ) : (
        <>
          <fieldset className="mb-3">
            <legend className="mb-1.5 text-[13.5px] font-semibold">{t('visitors.new.days')}</legend>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map(w => (
                <button
                  key={w}
                  type="button"
                  aria-pressed={d.days.includes(w)}
                  onClick={() =>
                    set('days', d.days.includes(w) ? d.days.filter(x => x !== w) : [...d.days, w])
                  }
                  className={cx(
                    'min-w-[44px] rounded-full px-2.5 py-1.5 text-[13px] font-semibold',
                    d.days.includes(w) ? 'bg-navy text-[#FDF8EE]' : 'bg-white/60 text-ink-2',
                  )}
                >
                  {t(`visitors.day.${w}` as MessageKey)}
                </button>
              ))}
            </div>
            {err('days') && <p className="mt-1 text-[12.5px] text-bad">{err('days')}</p>}
          </fieldset>
          <div className="grid gap-x-4 min-[700px]:grid-cols-2">
            <Input
              label={t('visitors.new.from')}
              type="time"
              value={d.windowStart}
              onChange={e => set('windowStart', e.target.value)}
              error={err('window')}
            />
            <Input
              label={t('visitors.new.to')}
              type="time"
              value={d.windowEnd}
              onChange={e => set('windowEnd', e.target.value)}
            />
            <Input
              label={t('visitors.new.startDate')}
              type="date"
              value={d.startDate}
              onChange={e => set('startDate', e.target.value)}
            />
            <Input
              label={t('visitors.new.endDate')}
              type="date"
              value={d.endDate}
              onChange={e => set('endDate', e.target.value)}
              error={err('endDate')}
            />
          </div>
        </>
      )}
      {d.visitorMobile.trim() !== '' && (
        <Checkbox
          label={t('visitors.new.send')}
          checked={d.sendToVisitor}
          onChange={e => set('sendToVisitor', e.target.checked)}
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button loading={busy} disabled={!online} onClick={submit}>
          {t('visitors.new.submit')}
        </Button>
        {!online && (
          <>
            <NeedsInternet />
            <span className="text-[13px] text-muted">{t('visitors.new.offlineDraft')}</span>
          </>
        )}
      </div>
    </Card>
  );
}

function Created({
  pass,
  society,
  onAnother,
}: {
  pass: PassSecrets;
  society: string;
  onAnother: () => void;
}) {
  const { t, locale } = useT();
  const zone = useSocietyZone();
  const [note, setNote] = useState<string | null>(null);
  return (
    <Card>
      <Alert tone="ok" className="mb-4">
        {t('visitors.new.created', { name: pass.visitorName })}
      </Alert>
      <PassCode code={pass.code} qrToken={pass.qrToken} name={pass.visitorName} />
      <p className="mt-2 text-center text-[13.5px]">
        {pass.passType === 'RECURRING'
          ? t('visitors.pass.dates', {
              from: dateText(pass.startDate, locale),
              to: dateText(pass.endDate, locale),
            })
          : validityText({ ...pass, daysOfWeek: [], windowStart: null, windowEnd: null }, t, locale, zone)}
      </p>
      {note && (
        <Alert tone="info" className="mt-3">
          {note}
        </Alert>
      )}
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <Button
          onClick={async () => {
            if ((await sharePass(pass, t, society)) === 'copied') setNote(t('visitors.pass.copied'));
          }}
        >
          {t('visitors.pass.share')}
        </Button>
        <Link
          className="inline-flex min-h-[40px] items-center px-3 font-semibold underline"
          href={residentHref(`/visitors/passes/${pass.id}`)}
        >
          {t('visitors.new.openPass')}
        </Link>
        <Button variant="glass" onClick={onAnother}>
          {t('visitors.new.another')}
        </Button>
      </div>
    </Card>
  );
}
