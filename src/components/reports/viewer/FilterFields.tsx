'use client';
import { useState } from 'react';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useLoad } from '@/hooks/useLoad';
import { accountsFundsService } from '@/services/accountsFunds.service';
import { accountsReportsService } from '@/services/accountsReports.service';
import { amenitiesAdminService } from '@/services/amenitiesAdmin.service';
import { collectionsService } from '@/services/collections.service';
import { helpdeskSettingsService } from '@/services/helpdeskSettings.service';
import { staffService } from '@/services/staff.people';
import { vendorsService } from '@/services/vendors.vendors';
import {
  AS_OF_PRESETS,
  RANGE_PRESETS,
  type DatePreset,
  type ReportDefinition,
  type ReportFilterDef,
} from '@/types/reports';
import { PRESET_LABEL, enumLabel } from '../format';
import { fyOptions, paiseToRupees, rupeesToPaise } from './viewState';

/** Date params owned by the date control of each `dateMode` (a MONTH / FY report's own filter renders itself). */
const DATE_KEYS_OF: Record<string, string[]> = { RANGE: ['preset', 'from', 'to'], AS_OF: ['preset', 'asOf'] };
const ON_DATE = 'DATE';

const text = (v: unknown): string =>
  v === null || v === undefined ? '' : Array.isArray(v) ? v.join(',') : String(v);

interface Props {
  def: ReportDefinition;
  /** Explicit values (URL and edits). */
  values: Record<string, string>;
  /** Resolved params of the last run, shown while a field has no explicit value. */
  resolved: Record<string, unknown>;
  today: string;
  errors: Record<string, string>;
  /** `null` clears the param (back to the report default). */
  onChange: (patch: Record<string, string | null>) => void;
}

/** The value a field shows: explicit, else what the last run resolved, else the definition default. */
const shown = (name: string, p: Props, fallback: unknown = null) =>
  p.values[name] ?? (text(p.resolved[name]) || text(fallback));

function DateControl(p: Props) {
  const { def, values, today, errors, onChange } = p;
  const own = new Set(def.filters.map(f => f.name));
  if (def.dateMode === 'RANGE') {
    const presets = (def.presets.length ? def.presets : [...RANGE_PRESETS]).filter(x =>
      (RANGE_PRESETS as readonly string[]).includes(x),
    );
    const preset =
      values.preset ??
      (values.from || values.to ? 'CUSTOM' : text(p.resolved.preset) || def.defaultPreset || '');
    return (
      <>
        <Select
          label="Date range"
          value={preset}
          onChange={e =>
            onChange(
              e.target.value === 'CUSTOM'
                ? { preset: 'CUSTOM' }
                : { preset: e.target.value || null, from: null, to: null },
            )
          }
          options={[
            ...(preset ? [] : [{ value: '', label: 'Report default' }]),
            ...presets.map(x => ({ value: x, label: PRESET_LABEL[x as DatePreset] ?? enumLabel(x) })),
          ]}
        />
        {preset === 'CUSTOM' && (
          <>
            <Input
              label="From"
              type="date"
              max={today}
              min="2000-01-01"
              value={values.from ?? text(p.resolved.from)}
              error={errors.from}
              onChange={e => onChange({ preset: 'CUSTOM', from: e.target.value || null })}
            />
            <Input
              label="To"
              type="date"
              max={today}
              min="2000-01-01"
              value={values.to ?? text(p.resolved.to)}
              error={errors.to}
              onChange={e => onChange({ preset: 'CUSTOM', to: e.target.value || null })}
            />
          </>
        )}
      </>
    );
  }
  if (def.dateMode === 'AS_OF') {
    const presets = (def.presets.length ? def.presets : [...AS_OF_PRESETS]).filter(x =>
      (AS_OF_PRESETS as readonly string[]).includes(x),
    );
    const v = values.asOf
      ? ON_DATE
      : (values.preset ?? (text(p.resolved.preset) || def.defaultPreset || 'TODAY'));
    return (
      <>
        <Select
          label="As of"
          value={v}
          onChange={e =>
            onChange(
              e.target.value === ON_DATE
                ? { preset: null, asOf: values.asOf ?? today }
                : { preset: e.target.value, asOf: null },
            )
          }
          options={[
            ...presets.map(x => ({ value: x, label: PRESET_LABEL[x as DatePreset] ?? enumLabel(x) })),
            { value: ON_DATE, label: 'On a date' },
          ]}
        />
        {v === ON_DATE && (
          <Input
            label="Date"
            type="date"
            max={today}
            min="2000-01-01"
            value={values.asOf ?? ''}
            error={errors.asOf}
            onChange={e => onChange({ asOf: e.target.value || today })}
          />
        )}
      </>
    );
  }
  if (def.dateMode === 'MONTH' && !own.has('month'))
    return (
      <Input
        label="Month"
        type="month"
        max={today.slice(0, 7)}
        value={shown('month', p) || today.slice(0, 7)}
        error={errors.month}
        onChange={e => onChange({ month: e.target.value || null })}
      />
    );
  if (def.dateMode === 'FY' && !own.has('financialYear')) {
    const fys = fyOptions(today);
    return (
      <Select
        label="Financial year"
        value={shown('financialYear', p) || fys[0]}
        onChange={e => onChange({ financialYear: e.target.value })}
        options={fys.map(y => ({ value: y, label: y }))}
      />
    );
  }
  return null;
}

/** Money filters are typed in rupees and sent as integer paise. */
function MoneyField({ f, p }: { f: ReportFilterDef; p: Props }) {
  const paise = shown(f.name, p, f.default);
  const [draft, setDraft] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const label = f.label.replace(/\s*\(?₹\)?$/, '');
  return (
    <Input
      label={`${label} (₹)`}
      inputMode="decimal"
      value={draft ?? paiseToRupees(paise)}
      error={bad ? 'Enter an amount in rupees, for example 5000 or 5000.50.' : p.errors[f.name]}
      onChange={e => {
        setDraft(e.target.value);
        const v = rupeesToPaise(e.target.value);
        setBad(v === null);
        if (v !== null) p.onChange({ [f.name]: v });
      }}
      onBlur={() => !bad && setDraft(null)}
    />
  );
}

type PickOption = { value: string; label: string };
const opt = (id: number, label: string): PickOption => ({ value: String(id), label: label || `#${id}` });
type Category = Awaited<ReturnType<typeof helpdeskSettingsService.categories>>[number];
const flatCategories = (list: Category[], parent = ''): PickOption[] =>
  list.flatMap(c => {
    const label = parent ? `${parent} › ${c.name}` : c.name;
    return [opt(c.id, label), ...flatCategories(c.children ?? [], label)];
  });

/**
 * ID filters with a list to pick from, by id (the URL keeps the id): funds and ledger accounts (module 13), buildings
 * and flats (module 09 lists, as the collections screens use them), vendors (module 20 picker list), staff (module 19),
 * amenities (module 18) and helpdesk categories (module 15). `search` pickers (flats) ask the API as the member types.
 */
const ID_PICKERS: Record<
  string,
  { load: (q: string) => Promise<PickOption[]>; placeholder: string; search?: string }
> = {
  fundId: {
    load: () =>
      accountsFundsService.options().then(l => l.map(f => ({ value: String(f.id), label: f.label }))),
    placeholder: 'Choose a fund',
  },
  ledgerAccountId: {
    load: () =>
      accountsReportsService
        .ledgerAccounts()
        .then(l => l.map(a => ({ value: String(a.id), label: a.code ? `${a.code} ${a.name}` : a.name }))),
    placeholder: 'Choose an account',
  },
  buildingId: {
    load: () => collectionsService.buildings().then(l => l.map(b => opt(b.id, b.label))),
    placeholder: 'Choose a building',
  },
  unitId: {
    load: q => collectionsService.units(q).then(l => l.map(u => opt(u.id, u.label))),
    placeholder: 'Choose a flat',
    search: 'Search flat',
  },
  vendorId: {
    load: () =>
      vendorsService
        .options({ includeInactive: true })
        .then(l => l.map(v => opt(v.id, v.tradeName || v.legalName))),
    placeholder: 'Choose a vendor',
  },
  staffId: {
    load: () => staffService.list({ limit: 100 }).then(r => r.items.map(x => opt(x.id, x.name))),
    placeholder: 'Choose a person',
  },
  amenityId: {
    load: () => amenitiesAdminService.list({ limit: 100 }).then(r => r.items.map(a => opt(a.id, a.name))),
    placeholder: 'Choose an amenity',
  },
  categoryId: {
    load: () => helpdeskSettingsService.categories('ALL').then(l => flatCategories(l)),
    placeholder: 'Choose a category',
  },
};

/**
 * A picker of one of `ID_PICKERS`; a required one has no "All" choice (the statement needs it before it runs). When the
 * list cannot be read (no right to the owner's list) the field falls back to typing the id.
 */
function IdPicker({ f, p, value }: { f: ReportFilterDef; p: Props; value: string }) {
  const picker = ID_PICKERS[f.name];
  const [q, setQ] = useState('');
  const term = picker.search ? q.trim() : '';
  const list = useLoad(() => picker.load(term), `pick-${f.name}-${term}`);
  const set = (v: string) => p.onChange({ [f.name]: v || null });
  if (list.error)
    return (
      <Input
        label={f.label}
        type="number"
        inputMode="numeric"
        min={1}
        step={1}
        required={f.required}
        value={value}
        error={p.errors[f.name]}
        onChange={e => set(e.target.value)}
      />
    );
  const options = list.data ?? [];
  const known = !value || options.some(o => o.value === value);
  return (
    <>
      {picker.search && (
        <Input
          label={picker.search}
          type="search"
          value={q}
          placeholder="A-1203"
          onChange={e => setQ(e.target.value)}
        />
      )}
      <Select
        label={f.label}
        required={f.required}
        value={value}
        disabled={list.loading && !list.data && !picker.search}
        error={p.errors[f.name]}
        onChange={e => set(e.target.value)}
        options={[
          { value: '', label: f.required ? picker.placeholder : 'All' },
          ...(known ? [] : [{ value, label: `#${value}` }]),
          ...options,
        ]}
      />
    </>
  );
}

/**
 * Options of an ENUM filter. With a default (`EFFECTIVE`) the default is preselected and there is no blank choice; a
 * blank "All" is offered only when the report has neither a default nor its own `ALL` value (which reads "All").
 */
export function enumOptions(f: Pick<ReportFilterDef, 'enum' | 'required' | 'default'>): PickOption[] {
  const values = f.enum ?? [];
  const hasDefault = f.default !== null && f.default !== undefined && f.default !== '';
  const blank =
    f.required || hasDefault ? [] : [{ value: '', label: values.includes('ALL') ? 'Report default' : 'All' }];
  return [...blank, ...values.map(x => ({ value: x, label: enumLabel(x) }))];
}

function FilterField({ f, p }: { f: ReportFilterDef; p: Props }) {
  // An emptied field stays empty (not back to the default); empty values are never sent.
  const set = (v: string | null) => p.onChange({ [f.name]: v });
  const value = shown(f.name, p, f.default);
  const error = p.errors[f.name];
  switch (String(f.type).toUpperCase()) {
    case 'MONEY':
      return <MoneyField f={f} p={p} />;
    case 'ID':
      if (ID_PICKERS[f.name]) return <IdPicker f={f} p={p} value={value} />;
      return (
        <Input
          label={f.label}
          type="number"
          inputMode="numeric"
          min={f.min ?? 1}
          max={f.max ?? undefined}
          step={1}
          value={value}
          error={error}
          onChange={e => set(e.target.value)}
        />
      );
    case 'INT':
      return (
        <Input
          label={f.label}
          type="number"
          inputMode="numeric"
          min={f.min ?? undefined}
          max={f.max ?? undefined}
          step={1}
          value={value}
          error={error}
          onChange={e => set(e.target.value)}
        />
      );
    case 'DATE':
      return (
        <Input
          label={f.label}
          type="date"
          max={p.today}
          value={value}
          error={error}
          onChange={e => set(e.target.value)}
        />
      );
    case 'MONTH':
      return (
        <Input
          label={f.label}
          type="month"
          max={p.today.slice(0, 7)}
          value={value}
          error={error}
          onChange={e => set(e.target.value)}
        />
      );
    case 'FY':
      return (
        <Select
          label={f.label}
          value={value}
          onChange={e => set(e.target.value)}
          options={[
            ...(f.required ? [] : [{ value: '', label: 'Current' }]),
            ...fyOptions(p.today).map(y => ({ value: y, label: y })),
          ]}
        />
      );
    case 'ENUM':
      return (
        <Select label={f.label} value={value} onChange={e => set(e.target.value)} options={enumOptions(f)} />
      );
    case 'ENUM_LIST': {
      const picked = value ? value.split(',') : [];
      return (
        <fieldset className="mb-4">
          <legend className="mb-1.5 text-[13.5px] font-semibold">{f.label}</legend>
          <div className="flex flex-wrap gap-x-4">
            {(f.enum ?? []).map(x => (
              <Checkbox
                key={x}
                label={enumLabel(x)}
                className="mb-1"
                checked={picked.includes(x)}
                onChange={e =>
                  set(
                    (e.target.checked ? [...picked, x] : picked.filter(y => y !== x))
                      .filter(Boolean)
                      .join(','),
                  )
                }
              />
            ))}
          </div>
          {error && <p className="text-[12.5px] font-medium text-bad">{error}</p>}
        </fieldset>
      );
    }
    case 'BOOL':
      return (
        <Checkbox
          label={f.label}
          checked={value === 'true'}
          error={error}
          onChange={e => set(e.target.checked ? 'true' : null)}
        />
      );
    default:
      return (
        <Input
          label={f.label}
          value={value}
          maxLength={f.max ?? 80}
          error={error}
          onChange={e => set(e.target.value)}
        />
      );
  }
}

/**
 * The filter fields of a report (spec 11.3): the date control of its `dateMode` (presets resolved by the server, a
 * custom range or as-of date in the society's calendar, month, financial year) and the report's own filters by type.
 */
export function FilterFields(p: Props) {
  const handled = new Set(DATE_KEYS_OF[p.def.dateMode] ?? []);
  return (
    <>
      <DateControl {...p} />
      {p.def.filters
        .filter(f => !handled.has(f.name))
        .map(f => (
          <FilterField key={f.name} f={f} p={p} />
        ))}
    </>
  );
}
