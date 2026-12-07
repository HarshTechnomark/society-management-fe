'use client';
import { useState, type ReactNode } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { ErrorState } from '@/components/common/ErrorState';
import { Segments } from '@/components/residents/common';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { shortDate } from '@/lib/money';
import { todayIST } from '@/lib/indiaDate';
import { schedulesService } from '@/services/vendors.assets';
import {
  ASSIGNEE_TYPES,
  FREQUENCIES,
  PRIORITIES,
  TRIGGER_TYPES,
  type Frequency,
  type Schedule,
  type ScheduleStatus,
} from '@/types/vendors';
import {
  PRIORITY_LABEL,
  SCHEDULE_STATUS_CHIP,
  isPlanError,
  isStale,
  milliText,
  plainVendorsError,
  recurrenceLabel,
  vendorsError,
} from '../format';
import { useVendorsCaps } from '../hooks';
import {
  IdSelect,
  StaleNote,
  useAssetOptions,
  useContractOptions,
  useLocations,
  useStaffOptions,
  useSubmit,
  useTriggerMeters,
  useVendorOptions,
} from '../assets/partC';
import {
  emptyScheduleForm,
  occurrences,
  recurrenceOf,
  scheduleBody,
  scheduleFormErrors,
  scheduleFormOf,
  schedulePatch,
  usesCalendar,
  usesMeter,
  type ScheduleForm,
} from './scheduleForm';

const TRIGGER_LABEL = {
  CALENDAR: 'By calendar',
  METER: 'By meter reading',
  CALENDAR_OR_METER: 'Calendar or meter, whichever first',
} as const;
const FREQ_LABEL: Record<Frequency, string> = {
  DAILY: 'Daily',
  WEEKLY: 'Weekly',
  MONTHLY: 'Monthly',
  QUARTERLY: 'Quarterly',
  HALF_YEARLY: 'Half-yearly',
  YEARLY: 'Yearly',
};
const ASSIGNEE_LABEL = { UNASSIGNED: 'Not assigned', STAFF: 'Society staff', VENDOR: 'Vendor' } as const;
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const PREVENTIVE_LABEL = { PREVENTIVE: 'Preventive service', INSPECTION: 'Inspection' } as const;

/** S10 schedule form fields with the recurrence builder, meter trigger, checklist and assignee. */
function ScheduleFields({
  f,
  set,
  err,
  readOnly,
}: {
  f: ScheduleForm;
  set: <K extends keyof ScheduleForm>(k: K, v: ScheduleForm[K]) => void;
  err: (k: string) => string | undefined;
  readOnly: boolean;
}) {
  const caps = useVendorsCaps();
  const assets = useAssetOptions(true, ['ACTIVE', 'STANDBY', 'UNDER_MAINTENANCE']);
  const locations = useLocations(f.targetMode === 'location');
  const staff = useStaffOptions(f.assigneeType === 'STAFF');
  const vendors = useVendorOptions(f.assigneeType === 'VENDOR');
  const contracts = useContractOptions(
    f.assigneeType === 'VENDOR' && f.assigneeVendorId != null && caps.contracts.read,
    f.assigneeVendorId,
  );
  const meters = useTriggerMeters(usesMeter(f.triggerType), f.targetMode === 'asset' ? f.assetId : null);
  const monthBased = f.frequency !== 'DAILY' && f.frequency !== 'WEEKLY';
  const triggers = TRIGGER_TYPES.filter(
    t => t === 'CALENDAR' || caps.schedules.meterTrigger || t === f.triggerType,
  );

  return (
    <fieldset disabled={readOnly} className="min-w-0">
      <Input
        label="Title"
        required
        maxLength={150}
        value={f.title}
        error={err('title')}
        placeholder="Monthly lift servicing"
        onChange={e => set('title', e.target.value)}
      />
      <Segments
        label="Schedule for"
        options={[
          { key: 'asset', label: 'An asset' },
          { key: 'location', label: 'A location' },
        ]}
        value={f.targetMode}
        onChange={k => set('targetMode', k)}
      />
      {f.targetMode === 'asset' ? (
        <IdSelect
          label="Asset"
          required
          value={f.assetId}
          onChange={v => set('assetId', v)}
          options={assets}
          none="Choose an asset"
          error={err('assetId')}
        />
      ) : (
        <IdSelect
          label="Location"
          required
          value={f.locationNodeId}
          onChange={v => set('locationNodeId', v)}
          options={locations}
          none="Choose a location"
          error={err('locationNodeId')}
        />
      )}
      <Select
        label="Work type"
        value={f.workType}
        onChange={e => set('workType', e.target.value as ScheduleForm['workType'])}
        options={(['PREVENTIVE', 'INSPECTION'] as const).map(w => ({ value: w, label: PREVENTIVE_LABEL[w] }))}
      />

      <h3 className="mb-2 mt-2 text-[13px] font-bold uppercase tracking-wide text-muted">When</h3>
      <Select
        label="Trigger"
        value={f.triggerType}
        error={err('triggerType')}
        onChange={e => set('triggerType', e.target.value as ScheduleForm['triggerType'])}
        options={triggers.map(t => ({ value: t, label: TRIGGER_LABEL[t] }))}
        hint={caps.schedules.meterTrigger ? undefined : 'Meter-based plans need a higher plan.'}
      />
      {usesCalendar(f.triggerType) && (
        <div className="grid gap-x-3 sm:grid-cols-3">
          <Select
            label="Repeats"
            value={f.frequency}
            onChange={e => set('frequency', e.target.value as Frequency)}
            options={FREQUENCIES.map(x => ({ value: x, label: FREQ_LABEL[x] }))}
          />
          <Input
            label="Every"
            inputMode="numeric"
            value={f.intervalCount}
            error={err('intervalCount')}
            onChange={e => set('intervalCount', e.target.value)}
          />
          {f.frequency === 'WEEKLY' && (
            <Select
              label="On"
              value={String(f.weekday)}
              onChange={e => set('weekday', Number(e.target.value))}
              options={WEEKDAYS.map((d, i) => ({ value: String(i + 1), label: d }))}
            />
          )}
          {monthBased && (
            <Input
              label="Day of month"
              inputMode="numeric"
              value={f.dayOfMonth}
              error={err('dayOfMonth')}
              onChange={e => set('dayOfMonth', e.target.value)}
            />
          )}
        </div>
      )}
      {usesCalendar(f.triggerType) && (
        <p className="mb-3 text-[13px] font-semibold" data-testid="recurrence-line">
          {recurrenceLabel({
            frequency: f.frequency,
            intervalCount: Number(f.intervalCount) || 1,
            weekday: f.weekday,
            dayOfMonth: Number(f.dayOfMonth) || null,
          })}
        </p>
      )}
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Input
          label="Starts on"
          type="date"
          required
          value={f.startDate}
          error={err('startDate')}
          onChange={e => set('startDate', e.target.value)}
        />
        <Input
          label="Ends on"
          type="date"
          value={f.endDate}
          error={err('endDate')}
          onChange={e => set('endDate', e.target.value)}
        />
        <Input
          label="Create work order days ahead"
          inputMode="numeric"
          value={f.leadDays}
          error={err('leadDays')}
          onChange={e => set('leadDays', e.target.value)}
        />
        <Input
          label="Skip if missed by days"
          inputMode="numeric"
          value={f.graceDays}
          error={err('graceDays')}
          onChange={e => set('graceDays', e.target.value)}
        />
      </div>
      {usesMeter(f.triggerType) && (
        <>
          <h3 className="mb-2 mt-2 text-[13px] font-bold uppercase tracking-wide text-muted">
            Meter trigger
          </h3>
          <IdSelect
            label="Meter"
            required
            value={f.meterId}
            onChange={v => set('meterId', v)}
            options={meters}
            none="Choose a run-hours meter"
            error={err('meterId')}
          />
          <div className="grid gap-x-3 sm:grid-cols-3">
            <Input
              label="Service every (units)"
              inputMode="decimal"
              value={f.meterInterval}
              error={err('meterIntervalMilli')}
              placeholder="250"
              onChange={e => set('meterInterval', e.target.value)}
            />
            <Input
              label="Warn early by"
              inputMode="decimal"
              value={f.earlyWarning}
              error={err('earlyWarningMilli')}
              hint="Default 10 %."
              onChange={e => set('earlyWarning', e.target.value)}
            />
            <Input
              label="Last service at"
              inputMode="decimal"
              value={f.lastServiceMeter}
              error={err('lastServiceMeterMilli')}
              onChange={e => set('lastServiceMeter', e.target.value)}
            />
          </div>
        </>
      )}

      <h3 className="mb-2 mt-2 text-[13px] font-bold uppercase tracking-wide text-muted">Who and how</h3>
      <Select
        label="Assign to"
        value={f.assigneeType}
        onChange={e => set('assigneeType', e.target.value as ScheduleForm['assigneeType'])}
        options={ASSIGNEE_TYPES.map(a => ({ value: a, label: ASSIGNEE_LABEL[a] }))}
      />
      {f.assigneeType === 'STAFF' && (
        <IdSelect
          label="Staff member"
          required
          value={f.assigneeStaffId}
          onChange={v => set('assigneeStaffId', v)}
          options={staff}
          none="Choose staff"
          error={err('assigneeStaffId')}
        />
      )}
      {f.assigneeType === 'VENDOR' && (
        <>
          <IdSelect
            label="Vendor"
            required
            value={f.assigneeVendorId}
            onChange={v => set('assigneeVendorId', v)}
            options={vendors}
            none="Choose a vendor"
            error={err('assigneeVendorId')}
          />
          <IdSelect
            label="Contract"
            value={f.vendorContractId}
            onChange={v => set('vendorContractId', v)}
            options={contracts}
            none="No contract"
            error={err('vendorContractId')}
          />
        </>
      )}
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Select
          label="Priority"
          value={f.priority}
          onChange={e => set('priority', e.target.value as ScheduleForm['priority'])}
          options={PRIORITIES.map(p => ({ value: p, label: PRIORITY_LABEL[p] }))}
        />
        <Input
          label="Estimated cost (₹)"
          inputMode="decimal"
          value={f.estimatedCost}
          error={err('estimatedCostPaise')}
          onChange={e => set('estimatedCost', e.target.value)}
        />
      </div>
      {caps.schedules.checklists && (
        <Input
          label="Checklist template number"
          inputMode="numeric"
          value={f.checklistTemplateId}
          error={err('checklistTemplateId')}
          hint="From Work app › Checklists. Leave empty for no checklist."
          onChange={e => set('checklistTemplateId', e.target.value)}
        />
      )}
      <Checkbox
        label="Photo proof needed at completion"
        checked={f.photoRequired}
        onChange={e => set('photoRequired', e.target.checked)}
      />
      <Textarea
        label="Instructions"
        maxLength={2000}
        value={f.instructions}
        error={err('instructions')}
        onChange={e => set('instructions', e.target.value)}
      />
    </fieldset>
  );
}

/** "Next 12 dates" panel: the live preview of the form, or the server's for a saved schedule. */
function Preview({
  dates,
  meterTarget,
}: {
  dates: string[];
  meterTarget: { targetMilli: number; warnAtMilli: number; lastReadingMilli: number | null } | null;
}) {
  return (
    <section className="mb-4 rounded-2xl bg-white/50 p-3" aria-label="Next dates">
      <h3 className="mb-1 text-[13px] font-bold uppercase tracking-wide text-muted">Next dates</h3>
      {dates.length ? (
        <ol className="flex flex-wrap gap-1.5 text-[13px]">
          {dates.map(d => (
            <li key={d}>
              <Chip tone="neutral">{shortDate(d)}</Chip>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-[13px] text-muted">No calendar dates for these settings.</p>
      )}
      {meterTarget && (
        <p className="mt-2 text-[13px]">
          Meter service due at {milliText(meterTarget.targetMilli)} (warning from{' '}
          {milliText(meterTarget.warnAtMilli)}
          ); last reading {milliText(meterTarget.lastReadingMilli)}.
        </p>
      )}
    </section>
  );
}

type StatusAsk = { to: ScheduleStatus; title: string; label: string } | null;

/**
 * S10 schedule drawer: a new schedule, or one saved schedule with its next 12 dates (server preview) and
 * Pause / Resume / Archive (6.7).
 */
export function ScheduleDrawer({
  id,
  assetId = null,
  onClose,
  onChanged,
}: {
  /** The schedule to open; null for a new one. */
  id: number | null;
  assetId?: number | null;
  onClose: () => void;
  onChanged: (id?: number) => void;
}) {
  const caps = useVendorsCaps();
  const toast = useToast();
  const load = useLoad(
    () =>
      id
        ? Promise.all([schedulesService.detail(id), schedulesService.preview(id).catch(() => null)]).catch(
            e => {
              throw plainVendorsError(e);
            },
          )
        : Promise.resolve(null),
    id,
  );
  const sched: Schedule | null = load.data?.[0] ?? null;
  const [form, setForm] = useState<ScheduleForm | null>(id ? null : emptyScheduleForm(assetId));
  const [touchedRecurrence, setTouched] = useState(false);
  const [local, setLocal] = useState<Record<string, string>>({});
  const [stale, setStale] = useState(false);
  const [ask, setAsk] = useState<StatusAsk>(null);
  const [busy, setBusy] = useState(false);
  const s = useSubmit();
  const gated = { meterTrigger: caps.schedules.meterTrigger, checklists: caps.schedules.checklists };
  const f = form ?? (sched ? scheduleFormOf(sched) : null);
  const editable = id ? caps.schedules.edit && sched?.status !== 'ARCHIVED' : caps.schedules.create;

  const set = <K extends keyof ScheduleForm>(k: K, v: ScheduleForm[K]) => {
    if (
      ['frequency', 'intervalCount', 'weekday', 'dayOfMonth', 'startDate', 'endDate', 'triggerType'].includes(
        k,
      )
    )
      setTouched(true);
    setForm(x => ({ ...(x ?? f!), [k]: v }));
  };
  const err = (k: string) => local[k] ?? s.fields[k];

  const save = async () => {
    if (!f) return;
    const e = scheduleFormErrors(f, gated, !id);
    setLocal(e);
    if (Object.keys(e).length) return;
    await s
      .run(async () => {
        if (sched) {
          await schedulesService.update(sched.id, schedulePatch(f, gated, sched.version));
          toast.show('Schedule saved');
          setForm(null);
          setTouched(false);
          load.reload();
          onChanged(sched.id);
        } else {
          const r = await schedulesService.create(scheduleBody(f, gated));
          toast.show(`Schedule added. Next due ${shortDate(r.nextDueDate)}`);
          onChanged(r.id);
        }
      })
      .catch(x => {
        if (isStale(x)) setStale(true);
      });
  };

  const setStatus = async (to: ScheduleStatus, reason?: string) => {
    if (!sched) return;
    setBusy(true);
    try {
      await schedulesService.setStatus(sched.id, {
        status: to,
        ...(reason ? { reason } : {}),
        version: sched.version,
      });
      toast.show(
        to === 'ACTIVE' ? 'Schedule resumed' : to === 'PAUSED' ? 'Schedule paused' : 'Schedule archived',
      );
      setAsk(null);
      setForm(null);
      load.reload();
      onChanged(sched.id);
    } catch (e) {
      setAsk(null);
      if (isStale(e)) setStale(true);
      else toast.show(vendorsError(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  let body: ReactNode;
  if (load.error != null) {
    body = isPlanError(load.error) ? (
      <PlanLocked title="Maintenance plans" />
    ) : (
      <ErrorState
        error={load.error}
        action={
          <Button size="sm" onClick={load.reload}>
            Try again
          </Button>
        }
        notFoundAction={
          <Button size="sm" variant="glass" onClick={onClose}>
            Close
          </Button>
        }
      />
    );
  } else if (!f) {
    body = (
      <div aria-busy="true" aria-label="Loading">
        {[0, 1, 2].map(i => (
          <div key={i} className="skeleton mb-2 h-12 w-full" />
        ))}
      </div>
    );
  } else {
    const live = usesCalendar(f.triggerType) ? occurrences(recurrenceOf(f), todayIST()) : [];
    const server = load.data?.[1] ?? null;
    const dates = sched && !touchedRecurrence && server ? server.occurrences : live;
    body = (
      <>
        {stale && (
          <StaleNote
            what="schedule"
            onReload={() => {
              setStale(false);
              setForm(null);
              load.reload();
            }}
          />
        )}
        {sched && (
          <div className="mb-3 flex flex-wrap items-center gap-1.5 text-[13px]">
            <Chip tone={SCHEDULE_STATUS_CHIP[sched.status][1]}>{SCHEDULE_STATUS_CHIP[sched.status][0]}</Chip>
            <span>Next due {shortDate(sched.nextDueDate)}</span>
            {sched.lastCompletedOn && <span>· last done {shortDate(sched.lastCompletedOn)}</span>}
            {sched.statusReason && <span>· {sched.statusReason}</span>}
          </div>
        )}
        {s.error && (
          <div className="mb-3">
            <Alert tone="bad">{s.error}</Alert>
          </div>
        )}
        <Preview
          dates={dates}
          meterTarget={sched && !touchedRecurrence ? (server?.meterTarget ?? null) : null}
        />
        <ScheduleFields f={f} set={set} err={err} readOnly={!editable} />
      </>
    );
  }

  const footer = (
    <>
      {sched && caps.schedules.edit && sched.status === 'ACTIVE' && (
        <Button
          variant="glass"
          onClick={() => setAsk({ to: 'PAUSED', title: 'Pause this schedule?', label: 'Pause' })}
        >
          Pause
        </Button>
      )}
      {sched && caps.schedules.edit && sched.status === 'PAUSED' && (
        <Button variant="glass" loading={busy} onClick={() => void setStatus('ACTIVE')}>
          Resume
        </Button>
      )}
      {sched && caps.schedules.edit && sched.status !== 'ARCHIVED' && (
        <Button
          variant="danger-soft"
          onClick={() => setAsk({ to: 'ARCHIVED', title: 'Archive this schedule?', label: 'Archive' })}
        >
          Archive
        </Button>
      )}
      {editable && f && (
        <Button loading={s.busy} onClick={() => void save()}>
          {sched ? 'Save' : 'Add schedule'}
        </Button>
      )}
    </>
  );

  return (
    <Drawer
      open
      size={640}
      onClose={onClose}
      title={sched ? sched.title : id ? 'Schedule' : 'New maintenance schedule'}
      description={
        sched?.asset ? `${sched.asset.assetCode} · ${sched.asset.name}` : (sched?.locationLabel ?? undefined)
      }
      footer={footer}
    >
      {body}
      {ask && (
        <ConfirmReason
          open
          title={ask.title}
          description={
            ask.to === 'ARCHIVED'
              ? 'No more work orders are created. Open work orders stay open.'
              : 'No work orders are created while paused. Missed dates are skipped on resume.'
          }
          confirmLabel={ask.label}
          minLength={5}
          maxLength={300}
          onCancel={() => setAsk(null)}
          onConfirm={r => setStatus(ask.to, r)}
        />
      )}
    </Drawer>
  );
}
