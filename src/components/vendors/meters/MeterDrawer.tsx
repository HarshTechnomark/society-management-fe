'use client';
import { useState } from 'react';
import { ErrorState } from '@/components/common/ErrorState';
import { UnitPicker } from '@/components/maintenance/invoices/InvoiceBits';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { todayIST } from '@/lib/indiaDate';
import { shortDate } from '@/lib/money';
import { assetsService } from '@/services/vendors.assets';
import { metersService } from '@/services/vendors.meters';
import { METER_SCOPES, METER_TYPES, type MeterDetail, type MeterStatus } from '@/types/vendors';
import {
  METER_SCOPE_LABEL,
  METER_STATUS_CHIP,
  METER_TYPE_LABEL,
  METER_UOM_LABEL,
  READING_FLAG_CHIP,
  READING_STATUS_CHIP,
  UOM_OF_METER,
  fieldErrorsOf,
  isStale,
  milliWithUom,
  vendorsError,
} from '../format';
import { useMeterDetail, type VendorsCaps } from '../hooks';
import {
  canBeBillable,
  emptyMeterForm,
  meterCreateBody,
  meterFormOf,
  meterFormProblems,
  meterPatchBody,
  replaceBody,
  replaceProblems,
  type MeterFormState,
  type ReplaceFormState,
} from './meterRules';

type Errors = Partial<Record<keyof MeterFormState, string>>;
/** API field → form field. */
const FIELD_OF: Record<string, keyof MeterFormState> = {
  unitId: 'unit',
  assetId: 'assetId',
  initialReadingMilli: 'initialReading',
};
const formErrorsOf = (e: unknown): Errors =>
  Object.fromEntries(Object.entries(fieldErrorsOf(e)).map(([k, v]) => [FIELD_OF[k] ?? k, v])) as Errors;

/** Assets for the ASSET scope picker (only when the asset register is readable). */
function AssetSelect({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (v: string) => void;
  error?: string;
}) {
  const list = useLoad(() => assetsService.list({ limit: 100 }).then(r => r.items), 'meter-assets');
  return (
    <Select
      label="Asset"
      required
      value={value}
      onChange={e => onChange(e.target.value)}
      error={error}
      options={[
        { value: '', label: list.loading ? 'Loading…' : 'Choose the asset' },
        ...(list.data ?? []).map(a => ({ value: String(a.id), label: `${a.assetCode} · ${a.name}` })),
      ]}
    />
  );
}

function MeterFields({
  form,
  set,
  errors,
  editing,
  initialLocked,
  assetsReadable,
}: {
  form: MeterFormState;
  set: (patch: Partial<MeterFormState>) => void;
  errors: Errors;
  editing: boolean;
  initialLocked: boolean;
  assetsReadable: boolean;
}) {
  const billableAllowed = canBeBillable(form.scope, form.meterType);
  const uom = METER_UOM_LABEL[UOM_OF_METER[form.meterType]];
  return (
    <div className="grid gap-3">
      <Input
        label="Meter code"
        required
        value={form.meterCode}
        disabled={editing}
        maxLength={30}
        hint={editing ? undefined : 'For example WM-A-302. Capital letters, digits and hyphens.'}
        onChange={e => set({ meterCode: e.target.value.toUpperCase() })}
        error={errors.meterCode}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <Select
          label="Type"
          required
          disabled={editing}
          value={form.meterType}
          onChange={e => set({ meterType: e.target.value as MeterFormState['meterType'] })}
          options={METER_TYPES.map(t => ({ value: t, label: METER_TYPE_LABEL[t] }))}
          hint={`Readings in ${uom}.`}
        />
        <Select
          label="Where"
          required
          disabled={editing}
          value={form.scope}
          onChange={e => set({ scope: e.target.value as MeterFormState['scope'] })}
          options={METER_SCOPES.filter(s => s !== 'ASSET' || assetsReadable || form.scope === 'ASSET').map(
            s => ({
              value: s,
              label: METER_SCOPE_LABEL[s],
            }),
          )}
        />
      </div>
      {form.scope === 'UNIT' && (
        <UnitPicker
          label="Flat"
          required
          value={form.unit}
          onChange={u => set({ unit: u })}
          error={errors.unit}
        />
      )}
      {form.scope === 'ASSET' && (
        <AssetSelect value={form.assetId} onChange={v => set({ assetId: v })} error={errors.assetId} />
      )}
      {billableAllowed && (
        <Switch
          label="Used for flat billing (one per flat and type)"
          checked={form.isBillable}
          onChange={v => set({ isBillable: v })}
        />
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          label="Multiplier"
          value={form.multiplier}
          inputMode="decimal"
          hint="1.0000 unless the meter has a CT ratio."
          onChange={e => set({ multiplier: e.target.value })}
          error={errors.multiplier}
        />
        <Input
          label={`Initial reading (${uom})`}
          value={form.initialReading}
          inputMode="decimal"
          disabled={initialLocked}
          hint={initialLocked ? 'Fixed once the meter has a reading.' : undefined}
          onChange={e => set({ initialReading: e.target.value })}
          error={errors.initialReading}
        />
        <Input
          label="Serial number"
          value={form.serialNo}
          maxLength={60}
          onChange={e => set({ serialNo: e.target.value })}
          error={errors.serialNo}
        />
        <Input
          label="Installed on"
          type="date"
          value={form.installedOn}
          max={todayIST()}
          onChange={e => set({ installedOn: e.target.value })}
          error={errors.installedOn}
        />
      </div>
      <Textarea
        label="Notes"
        value={form.notes}
        maxLength={500}
        onChange={e => set({ notes: e.target.value })}
        error={errors.notes}
      />
    </div>
  );
}

/** "Add meter" (8.8.2 POST). */
export function NewMeterDrawer({
  caps,
  onClose,
  onSaved,
}: {
  caps: VendorsCaps;
  onClose: () => void;
  onSaved: (id: number) => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState<MeterFormState>(emptyMeterForm);
  const [errors, setErrors] = useState<Errors>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<MeterFormState>) => setForm(f => ({ ...f, ...p }));
  const save = async () => {
    const found = meterFormProblems(form, todayIST());
    setErrors(found);
    setProblem(null);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const m = await metersService.create(meterCreateBody(form));
      toast.show(`Meter ${m.meterCode} added.`);
      onSaved(m.id);
    } catch (e) {
      setErrors(formErrorsOf(e));
      setProblem(vendorsError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Drawer
      open
      onClose={onClose}
      title="Add meter"
      description="The society main meter, common area meters, flat sub-meters or a meter on an asset."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} onClick={save}>
            Add meter
          </Button>
        </>
      }
    >
      {problem && (
        <Alert tone="bad" className="mb-3">
          {problem}
        </Alert>
      )}
      <MeterFields
        form={form}
        set={set}
        errors={errors}
        editing={false}
        initialLocked={false}
        assetsReadable={caps.assets.read}
      />
    </Drawer>
  );
}

const STATUS_ACTIONS: {
  to: Extract<MeterStatus, 'ACTIVE' | 'FAULTY' | 'REMOVED'>;
  label: string;
  from: MeterStatus[];
}[] = [
  { to: 'FAULTY', label: 'Mark faulty', from: ['ACTIVE'] },
  { to: 'ACTIVE', label: 'Mark working', from: ['FAULTY'] },
  { to: 'REMOVED', label: 'Remove meter', from: ['ACTIVE', 'FAULTY'] },
];

/** S13 meter drawer: details, the last 12 readings, edit, status, replace (8.8.1 … 8.8.3). */
export function MeterDrawer({
  meterId,
  caps,
  onClose,
  onChanged,
}: {
  meterId: number;
  caps: VendorsCaps;
  onClose: () => void;
  onChanged: (openId?: number) => void;
}) {
  const detail = useMeterDetail(meterId);
  const m = detail.data;
  return (
    <Drawer open onClose={onClose} title={m ? `Meter ${m.meterCode}` : 'Meter'} size={640}>
      {detail.error ? (
        <ErrorState
          error={detail.error}
          action={
            <Button size="sm" onClick={detail.reload}>
              Try again
            </Button>
          }
          notFoundAction={null}
        />
      ) : !m ? (
        <div aria-busy="true" aria-label="Loading" className="skeleton h-48 w-full" />
      ) : (
        <MeterBody key={m.version} m={m} caps={caps} reload={detail.reload} onChanged={onChanged} />
      )}
    </Drawer>
  );
}

function MeterBody({
  m,
  caps,
  reload,
  onChanged,
}: {
  m: MeterDetail;
  caps: VendorsCaps;
  reload: () => void;
  onChanged: (openId?: number) => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState<MeterFormState>(() => meterFormOf(m));
  const [errors, setErrors] = useState<Errors>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [replacing, setReplacing] = useState(false);
  const set = (p: Partial<MeterFormState>) => setForm(f => ({ ...f, ...p }));
  const live = m.status === 'ACTIVE' || m.status === 'FAULTY';
  const editable = caps.meters.edit && m.status !== 'REMOVED' && m.status !== 'REPLACED';
  const [label, tone] = METER_STATUS_CHIP[m.status];

  const fail = (e: unknown) => {
    setErrors(formErrorsOf(e));
    setProblem(vendorsError(e));
    if (isStale(e)) reload();
  };
  const save = async () => {
    const found = meterFormProblems(form, todayIST(), true);
    setErrors(found);
    setProblem(null);
    if (Object.keys(found).length) return;
    const body = meterPatchBody(m, form);
    if (Object.keys(body).length === 1) return toast.show('Nothing to save.');
    setBusy('save');
    try {
      await metersService.update(m.id, body);
      toast.show('Meter saved.');
      onChanged(m.id);
      reload();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };
  const setStatus = async (to: Extract<MeterStatus, 'ACTIVE' | 'FAULTY' | 'REMOVED'>) => {
    setBusy(to);
    setProblem(null);
    try {
      await metersService.update(m.id, { status: to, version: m.version });
      toast.show(`Meter ${METER_STATUS_CHIP[to][0].toLowerCase()}.`);
      onChanged(m.id);
      reload();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone={tone}>{label}</Chip>
        <Chip tone="info">{METER_TYPE_LABEL[m.meterType]}</Chip>
        <span className="text-[13.5px] text-muted">
          {METER_SCOPE_LABEL[m.scope]}
          {m.unit ? ` ${m.unit.label}` : ''}
          {m.asset ? ` ${m.asset.assetCode}` : ''}
          {m.isBillable ? ' · billable' : ''}
        </span>
      </div>
      <p className="text-[14px]">
        Last reading <strong>{milliWithUom(m.lastReadingMilli, m.uom)}</strong>
        {m.lastReadingDate ? ` on ${shortDate(m.lastReadingDate)}` : ''}
        {m.multiplier !== '1.0000' ? ` · multiplier ${m.multiplier}` : ''}
      </p>
      {m.replacedBy && (
        <Alert tone="info">
          Replaced by {m.replacedBy.meterCode}
          {m.statusChangedAt ? ` on ${shortDate(m.statusChangedAt)}` : ''}.
        </Alert>
      )}
      {problem && <Alert tone="bad">{problem}</Alert>}

      {caps.meters.edit && live && (
        <div className="flex flex-wrap gap-1.5" aria-label="Meter actions">
          {STATUS_ACTIONS.filter(a => a.from.includes(m.status)).map(a => (
            <Button
              key={a.to}
              size="xs"
              variant={a.to === 'REMOVED' ? 'danger-soft' : 'glass'}
              loading={busy === a.to}
              onClick={() => setStatus(a.to)}
            >
              {a.label}
            </Button>
          ))}
          <Button size="xs" variant="glass" onClick={() => setReplacing(true)}>
            Replace meter
          </Button>
        </div>
      )}

      <section>
        <h3 className="mb-2 text-[14px] font-semibold">Recent readings</h3>
        {m.recentReadings.length === 0 ? (
          <p className="text-[13.5px] text-muted">No readings yet.</p>
        ) : (
          <ul className="grid gap-1.5" aria-label="Recent readings">
            {m.recentReadings.map(r => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 text-[13.5px]">
                <span className="w-24">{shortDate(r.readingDate)}</span>
                <span className="w-28 font-semibold">{milliWithUom(r.readingMilli, m.uom)}</span>
                <span className="text-muted">+{milliWithUom(r.consumptionMilli, m.uom)}</span>
                <Chip tone={READING_STATUS_CHIP[r.status][1]}>{READING_STATUS_CHIP[r.status][0]}</Chip>
                {r.flag !== 'NONE' && (
                  <Chip tone={READING_FLAG_CHIP[r.flag][1]}>{READING_FLAG_CHIP[r.flag][0]}</Chip>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {editable && (
        <section>
          <h3 className="mb-2 text-[14px] font-semibold">Edit</h3>
          <MeterFields
            form={form}
            set={set}
            errors={errors}
            editing
            initialLocked={m.lastReadingMilli != null}
            assetsReadable={caps.assets.read}
          />
          <div className="mt-2 flex justify-end">
            <Button size="sm" loading={busy === 'save'} onClick={save}>
              Save changes
            </Button>
          </div>
        </section>
      )}

      {replacing && (
        <ReplaceMeterDialog
          m={m}
          onClose={() => setReplacing(false)}
          onDone={newId => {
            setReplacing(false);
            onChanged(newId);
          }}
          onStale={reload}
        />
      )}
    </div>
  );
}

/** 8.8.3 (BR-21-71): old meter → REPLACED, a new meter with the same place, type and billing flag. */
export function ReplaceMeterDialog({
  m,
  onClose,
  onDone,
  onStale,
}: {
  m: MeterDetail;
  onClose: () => void;
  onDone: (newMeterId: number) => void;
  onStale: () => void;
}) {
  const toast = useToast();
  const uom = METER_UOM_LABEL[m.uom];
  const [f, setF] = useState<ReplaceFormState>({
    replacedOn: todayIST(),
    finalReading: '',
    newMeterCode: '',
    newSerialNo: '',
    newInitialReading: '0',
  });
  const [errors, setErrors] = useState<Partial<Record<keyof ReplaceFormState, string>>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<ReplaceFormState>) => setF(x => ({ ...x, ...p }));
  const submit = async () => {
    const found = replaceProblems(f, m, todayIST());
    setErrors(found);
    setProblem(null);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const r = await metersService.replace(m.id, replaceBody(f, m.version));
      toast.show(`Meter replaced by ${f.newMeterCode.trim().toUpperCase()}.`);
      onDone(r.newMeterId);
    } catch (e) {
      setProblem(vendorsError(e));
      if (isStale(e)) onStale();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Replace meter ${m.meterCode}?`}
      description="The new meter keeps the place, type and billing setting. The old one stays in history."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} onClick={submit}>
            Replace meter
          </Button>
        </>
      }
    >
      {problem && (
        <Alert tone="bad" className="mb-3">
          {problem}
        </Alert>
      )}
      <div className="grid gap-3">
        <Input
          label="Replaced on"
          type="date"
          required
          max={todayIST()}
          value={f.replacedOn}
          onChange={e => set({ replacedOn: e.target.value })}
          error={errors.replacedOn}
        />
        <Input
          label={`Final reading of the old meter (${uom})`}
          inputMode="decimal"
          value={f.finalReading}
          hint="Optional. Saved as the old meter's last reading on that date."
          onChange={e => set({ finalReading: e.target.value })}
          error={errors.finalReading}
        />
        <Input
          label="New meter code"
          required
          maxLength={30}
          value={f.newMeterCode}
          onChange={e => set({ newMeterCode: e.target.value.toUpperCase() })}
          error={errors.newMeterCode}
        />
        <Input
          label="New serial number"
          maxLength={60}
          value={f.newSerialNo}
          onChange={e => set({ newSerialNo: e.target.value })}
          error={errors.newSerialNo}
        />
        <Input
          label={`New meter reading (${uom})`}
          required
          inputMode="decimal"
          value={f.newInitialReading}
          onChange={e => set({ newInitialReading: e.target.value })}
          error={errors.newInitialReading}
        />
      </div>
    </Modal>
  );
}
