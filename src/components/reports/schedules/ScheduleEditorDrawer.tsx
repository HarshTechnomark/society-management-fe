'use client';
import { useEffect, useMemo, useState } from 'react';
import { RoleChecks, useRoles } from '@/components/approvals/rules/pickers';
import { Segments } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { cx } from '@/components/ui/cx';
import { useLoad } from '@/hooks/useLoad';
import { ApiError } from '@/lib/apiClient';
import { accessControlService } from '@/services/access-control.service';
import { schedulesService } from '@/services/reports.saved';
import {
  COMMITTEE_PACK_KEY,
  EXPORT_FORMATS,
  type DatePreset,
  type ExportFormat,
  type ReportSetup,
  type Schedule,
  type ScheduleFrequency,
  type ScheduleInput,
  type SchedulePatch,
} from '@/types/reports';
import {
  DEFAULT_TZ,
  FILTER_DEBOUNCE_MS,
  FORMAT_LABEL,
  PRESET_LABEL,
  dateTimeText,
  fieldErrorsOf,
  fieldLabel,
  isStale,
  reportsError,
} from '../format';
import {
  refreshScheduleUsage,
  useCatalogue,
  useReportDefinition,
  useReportsCaps,
  useScheduleUsage,
} from '../hooks';
import {
  MAX_RECIPIENTS,
  WEEKDAYS,
  nextRunsLocal,
  scheduleFormErrors,
  scheduleParams,
  type ScheduleRule,
} from './scheduleRules';

const FREQUENCIES: { key: ScheduleFrequency; label: string }[] = [
  { key: 'DAILY', label: 'Daily' },
  { key: 'WEEKLY', label: 'Weekly' },
  { key: 'MONTHLY', label: 'Monthly' },
];
const DAYS_OF_MONTH = Array.from({ length: 28 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }));
const HOURS = Array.from({ length: 24 }, (_, i) => ({
  value: String(i).padStart(2, '0'),
  label: String(i).padStart(2, '0'),
}));
const MINUTES = Array.from({ length: 12 }, (_, i) => ({
  value: String(i * 5).padStart(2, '0'),
  label: String(i * 5).padStart(2, '0'),
}));

interface Person {
  userId: number;
  name: string;
}

const isoRunText = (iso: string, tz = DEFAULT_TZ) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toLocaleDateString('en-GB', { weekday: 'short', timeZone: tz })} ${dateTimeText(iso, tz)}`;
};

/**
 * Spec 11.4 schedule editor (Premium `reports.scheduled_report_emails`, needs `reports.reports.export`): report,
 * date preset (never custom dates), format, frequency, week day buttons Mon to Sun or day of month 1-28, time in
 * 5 minute steps (society time), recipients (roles and people, 1-20), name, and a preview of the next three runs.
 * New from the viewer (`setup`) or from the Scheduled tab (report picker), edit with `schedule` (PATCH with
 * `version`). A new schedule uses one of `limit.scheduled_reports` (402 USAGE_LIMIT_EXCEEDED when full).
 */
export function ScheduleEditorDrawer({
  open,
  onClose,
  setup,
  schedule,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  setup?: ReportSetup | null;
  schedule?: Schedule | null;
  onSaved?: (s: Schedule) => void;
}) {
  if (!open) return null;
  return (
    <Editor
      key={schedule ? `${schedule.id}-${schedule.version}` : (setup?.reportKey ?? 'new')}
      onClose={onClose}
      setup={setup ?? null}
      schedule={schedule ?? null}
      onSaved={onSaved}
    />
  );
}

function Editor({
  onClose,
  setup,
  schedule,
  onSaved,
}: {
  onClose: () => void;
  setup: ReportSetup | null;
  schedule: Schedule | null;
  onSaved?: (s: Schedule) => void;
}) {
  const caps = useReportsCaps();
  const toast = useToast();
  const usage = useScheduleUsage();
  const { roles, names } = useRoles();

  const fixedKey = schedule?.reportKey ?? setup?.reportKey ?? null;
  const catalogue = useCatalogue(!fixedKey && caps.schedules.edit);
  const choices = useMemo(
    () =>
      (catalogue.data ?? []).flatMap(g => g.reports).filter(r => r.available && r.exportFormats.length > 0),
    [catalogue.data],
  );
  const [picked, setPicked] = useState<string>('');
  const reportKey = fixedKey ?? (picked || null);
  const def = useReportDefinition(reportKey);
  const isPack = reportKey === COMMITTEE_PACK_KEY;

  const baseParams = schedule?.params ?? setup?.params ?? {};
  const askedPreset = (baseParams.preset as DatePreset | undefined) ?? null;
  const presets: DatePreset[] = (def.data?.presets ?? []).filter(p => p !== 'CUSTOM');
  const [preset, setPreset] = useState<DatePreset | null>(
    askedPreset && askedPreset !== 'CUSTOM' ? askedPreset : null,
  );
  const effPreset: DatePreset | null =
    presets.length === 0
      ? null
      : preset && presets.includes(preset)
        ? preset
        : def.data?.defaultPreset && presets.includes(def.data.defaultPreset)
          ? def.data.defaultPreset
          : presets[0];

  const offered = EXPORT_FORMATS.filter(f =>
    isPack ? f === 'PDF' : (def.data?.exportFormats ?? EXPORT_FORMATS).includes(f),
  );
  const [format, setFormat] = useState<ExportFormat>(schedule?.format ?? 'PDF');
  const effFormat = offered.includes(format) ? format : (offered[0] ?? format);

  const [frequency, setFrequency] = useState<ScheduleFrequency>(
    schedule?.frequency ?? (isPack ? 'MONTHLY' : 'WEEKLY'),
  );
  const effFrequency: ScheduleFrequency = isPack ? 'MONTHLY' : frequency;
  const [dayOfWeek, setDayOfWeek] = useState<number>(schedule?.dayOfWeek ?? 1);
  const [dayOfMonth, setDayOfMonth] = useState<number>(schedule?.dayOfMonth ?? 1);
  const [timeOfDay, setTimeOfDay] = useState(schedule?.timeOfDay || '09:00');
  const [hh, mm] = timeOfDay.split(':');

  const [roleKeys, setRoleKeys] = useState<string[]>(
    (schedule?.recipients ?? []).flatMap(r => (r.type === 'ROLE' ? [r.roleKey] : [])),
  );
  const [people, setPeople] = useState<Person[]>(
    (schedule?.recipients ?? []).flatMap(r =>
      r.type === 'USER' ? [{ userId: r.userId, name: r.name ?? `Member ${r.userId}` }] : [],
    ),
  );
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), FILTER_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [search]);
  const found = useLoad(
    () =>
      term.length >= 2
        ? accessControlService
            .members({ search: term, status: 'ACTIVE', limit: 8 })
            .then(r => r.data.map<Person>(m => ({ userId: m.userId, name: m.name })))
            .catch(() => [] as Person[])
        : Promise.resolve([] as Person[]),
    `people-${term}`,
  );

  const reportName =
    schedule?.reportName || def.data?.name || choices.find(c => c.key === reportKey)?.name || reportKey || '';
  const [name, setName] = useState<string | null>(schedule?.name ?? null);
  const nameValue = name ?? (reportName ? `${reportName} (${effFrequency.toLowerCase()})` : '');

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const rule: ScheduleRule = {
    frequency: effFrequency,
    dayOfWeek: effFrequency === 'WEEKLY' ? dayOfWeek : null,
    dayOfMonth: effFrequency === 'MONTHLY' ? dayOfMonth : null,
    timeOfDay,
  };
  const unchangedRule =
    !!schedule &&
    schedule.frequency === rule.frequency &&
    schedule.timeOfDay === rule.timeOfDay &&
    (rule.frequency !== 'WEEKLY' || schedule.dayOfWeek === rule.dayOfWeek) &&
    (rule.frequency !== 'MONTHLY' || schedule.dayOfMonth === rule.dayOfMonth);
  const preview =
    unchangedRule && schedule!.nextRuns.length
      ? schedule!.nextRuns.slice(0, 3).map(i => isoRunText(i))
      : nextRunsLocal(rule, new Date());
  const recipientCount = roleKeys.length + people.length;
  const touchRecipients = () =>
    setErrors(e => {
      const next = { ...e };
      delete next.recipients;
      return next;
    });
  const full = !schedule && usage !== null && usage.limit !== null && usage.used >= usage.limit;
  const customDropped = askedPreset === 'CUSTOM' || (!!baseParams.from && !askedPreset);

  const submit = async () => {
    if (!reportKey) {
      setErrors({ reportKey: 'Pick a report.' });
      return;
    }
    const local = scheduleFormErrors({
      name: nameValue,
      rule,
      preset: effPreset,
      recipients: recipientCount,
    });
    setErrors(local);
    setError(null);
    if (Object.keys(local).length) return;
    const recipients = [
      ...roleKeys.map(roleKey => ({ type: 'ROLE' as const, roleKey })),
      ...people.map(p => ({ type: 'USER' as const, userId: p.userId })),
    ];
    const when = {
      frequency: rule.frequency,
      ...(rule.frequency === 'WEEKLY' ? { dayOfWeek } : {}),
      ...(rule.frequency === 'MONTHLY' ? { dayOfMonth } : {}),
      timeOfDay,
    };
    const params = scheduleParams(baseParams, effPreset);
    setBusy(true);
    try {
      let saved: Schedule;
      if (schedule) {
        const body: SchedulePatch = {
          version: schedule.version,
          name: nameValue.trim(),
          params,
          format: effFormat,
          ...when,
          recipients,
        };
        saved = await schedulesService.update(schedule.id, body);
      } else {
        const body: ScheduleInput = {
          name: nameValue.trim(),
          reportKey,
          params,
          ...(setup?.columns?.length && caps.saved.columns ? { columns: setup.columns } : {}),
          ...(setup?.sortBy
            ? { sortBy: setup.sortBy, ...(setup.sortDir ? { sortDir: setup.sortDir } : {}) }
            : {}),
          ...(setup?.savedReportId ? { savedReportId: setup.savedReportId } : {}),
          format: effFormat,
          ...when,
          recipients,
        };
        saved = await schedulesService.create(body);
        refreshScheduleUsage();
      }
      const next = saved.nextRuns[0] ?? saved.nextRunAt;
      toast.show(next ? `Schedule saved. Next run ${isoRunText(next)}.` : 'Schedule saved');
      onSaved?.(saved);
      onClose();
    } catch (e) {
      const code = e instanceof ApiError ? e.code : '';
      const text = reportsError(e);
      if (code === 'DUPLICATE') setErrors({ name: text });
      else if (code === 'SCHEDULE_RECIPIENTS_INVALID') setErrors({ recipients: text });
      else {
        const fe = fieldErrorsOf(e);
        setErrors(fe);
        setError(
          isStale(e)
            ? `${text} Close the editor and open the schedule again.`
            : code === 'VALIDATION_FAILED' && Object.keys(fe).length
              ? `Check ${Object.keys(fe).map(fieldLabel).join(', ').toLowerCase()}.`
              : text,
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const title = schedule ? 'Edit schedule' : 'Schedule report';
  if (!caps.schedules.edit)
    return (
      <Drawer open onClose={onClose} title={title}>
        <p className="rounded-[12px] bg-[#f6e6c9] px-3 py-2 text-[13.5px] text-[#6f4200]">
          Scheduled report emails are part of the Premium plan and need the permission to export reports.
        </p>
      </Drawer>
    );

  return (
    <Drawer
      open
      onClose={onClose}
      title={title}
      description={`Runs in society time (${DEFAULT_TZ}). Files are always masked.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} disabled={full} onClick={submit}>
            {schedule ? 'Save changes' : 'Create schedule'}
          </Button>
        </>
      }
    >
      {full && (
        <Alert tone="warn">
          You have used all {usage?.limit} schedules in your plan. Delete one or upgrade to add more.
        </Alert>
      )}
      {error && <Alert tone="bad">{error}</Alert>}

      {fixedKey ? (
        <div className="mb-4">
          <p className="text-[13px] font-semibold">Report</p>
          <p className="text-[15px]">{reportName}</p>
        </div>
      ) : (
        <Select
          label="Report"
          required
          value={picked}
          error={errors.reportKey}
          onChange={e => setPicked(e.target.value)}
          options={[
            { value: '', label: catalogue.loading ? 'Loading reports…' : 'Pick a report' },
            ...choices.map(c => ({ value: c.key, label: c.name })),
          ]}
        />
      )}

      {presets.length > 0 && (
        <Select
          label="Date range"
          value={effPreset ?? ''}
          error={errors.preset}
          hint={
            customDropped
              ? 'Custom dates cannot repeat, so a preset is used.'
              : 'Worked out on the day of each run.'
          }
          onChange={e => setPreset(e.target.value as DatePreset)}
          options={presets.map(p => ({ value: p, label: PRESET_LABEL[p] ?? p }))}
        />
      )}

      <p className="mb-1.5 text-[13px] font-semibold">Format</p>
      <Segments
        label="Format"
        options={offered.map(f => ({ key: f, label: FORMAT_LABEL[f] }))}
        value={effFormat}
        onChange={setFormat}
      />

      <p className="mb-1.5 text-[13px] font-semibold">How often</p>
      {isPack ? (
        <p className="mb-3 text-[13.5px] text-muted">The committee pack is sent monthly.</p>
      ) : (
        <Segments label="Frequency" options={FREQUENCIES} value={effFrequency} onChange={setFrequency} />
      )}

      {effFrequency === 'WEEKLY' && (
        <div className="mb-3">
          <div role="group" aria-label="Day of the week" className="grid grid-cols-7 gap-1">
            {WEEKDAYS.map((d, i) => (
              <button
                key={d}
                type="button"
                aria-pressed={dayOfWeek === i + 1}
                onClick={() => setDayOfWeek(i + 1)}
                className={cx(
                  'h-10 rounded-[10px] text-[13px] font-semibold',
                  dayOfWeek === i + 1 ? 'bg-navy text-[#FDF8EE]' : 'bg-white/70 text-ink-2 hover:bg-white',
                )}
              >
                {d}
              </button>
            ))}
          </div>
          {errors.dayOfWeek && <p className="mt-1 text-[12.5px] font-medium text-bad">{errors.dayOfWeek}</p>}
        </div>
      )}
      {effFrequency === 'MONTHLY' && (
        <Select
          label="Day of the month"
          hint="1 to 28, so every month has it."
          value={String(dayOfMonth)}
          error={errors.dayOfMonth}
          onChange={e => setDayOfMonth(Number(e.target.value))}
          options={DAYS_OF_MONTH}
        />
      )}

      <fieldset className="mb-1 grid grid-cols-2 gap-3">
        <legend className="mb-1.5 text-[13px] font-semibold">Time</legend>
        <Select
          label="Hour"
          value={hh}
          onChange={e => setTimeOfDay(`${e.target.value}:${mm}`)}
          options={HOURS}
        />
        <Select
          label="Minute"
          value={mm}
          error={errors.timeOfDay}
          onChange={e => setTimeOfDay(`${hh}:${e.target.value}`)}
          options={MINUTES}
        />
      </fieldset>

      <section
        aria-label="Next runs"
        className="mb-4 rounded-[12px] bg-[#d8ebf3] px-3 py-2 text-[13px] text-[#0a4a63]"
      >
        {schedule && schedule.status !== 'ACTIVE' ? (
          <p>This schedule is paused. It runs again after Resume.</p>
        ) : preview.length ? (
          <p>Next runs: {preview.join(' · ')}</p>
        ) : (
          <p>Pick a time to see the next runs.</p>
        )}
      </section>

      <div className="mb-3">
        <RoleChecks
          legend="Send to roles"
          roles={roles}
          value={roleKeys}
          onChange={v => {
            setRoleKeys(v);
            touchRecipients();
          }}
        />
      </div>
      <div className="mb-2">
        <Input
          label="Add people"
          value={search}
          placeholder="Type a name"
          onChange={e => setSearch(e.target.value)}
        />
        {(found.data ?? []).filter(p => !people.some(x => x.userId === p.userId)).length > 0 && (
          <ul aria-label="People found" className="-mt-2 mb-3 flex flex-col gap-1">
            {(found.data ?? [])
              .filter(p => !people.some(x => x.userId === p.userId))
              .map(p => (
                <li key={p.userId}>
                  <button
                    type="button"
                    className="w-full rounded-[10px] bg-white/70 px-3 py-2 text-left text-[14px] hover:bg-white"
                    onClick={() => {
                      setPeople(l => [...l, p]);
                      touchRecipients();
                      setSearch('');
                    }}
                  >
                    Add {p.name}
                  </button>
                </li>
              ))}
          </ul>
        )}
        {people.length > 0 && (
          <ul aria-label="People" className="mb-2 flex flex-wrap gap-1.5">
            {people.map(p => (
              <li
                key={p.userId}
                className="flex items-center gap-1 rounded-full bg-white/80 py-1 pl-3 pr-1 text-[13px] font-semibold"
              >
                {p.name}
                <button
                  type="button"
                  aria-label={`Remove ${p.name}`}
                  onClick={() => setPeople(l => l.filter(x => x.userId !== p.userId))}
                  className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-black/5"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className={cx('mb-4 text-[12.5px]', errors.recipients ? 'font-medium text-bad' : 'text-muted')}>
        {errors.recipients ??
          `${recipientCount} of ${MAX_RECIPIENTS} recipients. Recipients without access to this report are skipped.`}
      </p>
      {roleKeys.some(k => !names[k]) && roles.length > 0 && (
        <p className="mb-3 text-[12.5px] text-[#6f4200]">
          A role that no longer exists is still listed above.
        </p>
      )}

      <Input
        label="Name"
        required
        maxLength={80}
        value={nameValue}
        error={errors.name}
        onChange={e => setName(e.target.value)}
      />
    </Drawer>
  );
}
