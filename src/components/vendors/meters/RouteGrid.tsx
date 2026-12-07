'use client';
import { useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { ApiError } from '@/lib/apiClient';
import { fileUploadAvailable, uploadFile } from '@/lib/fileUpload';
import { todayIST } from '@/lib/indiaDate';
import { shortDate } from '@/lib/money';
import { collectionsService } from '@/services/collections.service';
import { readingsService } from '@/services/vendors.meters';
import {
  METER_TYPES,
  type MeterType,
  type ReadingSaved,
  type ReadingType,
  type RouteRow,
} from '@/types/vendors';
import {
  METER_TYPE_LABEL,
  METER_UOM_LABEL,
  READING_FLAG_CHIP,
  WORK_PHOTO_ACCEPT,
  milliWithUom,
  vendorsError,
} from '../format';
import { useRouteSheet, useVendorsMeta } from '../hooks';
import {
  MAX_READINGS_PER_CALL,
  emptyEntry,
  livePreview,
  readingIndexOf,
  readingInputOf,
  type EntryRow,
} from './meterRules';

const TYPE_LABEL: Record<ReadingType, string> = {
  NORMAL: 'Normal',
  ESTIMATED: 'Estimated',
  RESET: 'Meter reset',
};

/**
 * S13 "Enter readings" route grid (8.9.1 `route=true`, 8.9.2): tower and type filters, one row per active meter with
 * the last reading, the new reading, a photo button, live consumption and the flag. Saves all filled rows in one call
 * (all or nothing); a refused row shows its error.
 */
export function RouteGrid({ onSaved }: { onSaved: () => void }) {
  const toast = useToast();
  const [buildingId, setBuildingId] = useState('');
  const [meterType, setMeterType] = useState<MeterType | ''>('WATER');
  const [readingDate, setReadingDate] = useState(todayIST());
  const [entries, setEntries] = useState<Record<number, EntryRow>>({});
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [saved, setSaved] = useState<Record<number, ReadingSaved>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const buildings = useLoad(() => collectionsService.buildings().catch(() => []), 'meter-buildings');
  const sheet = useRouteSheet({
    buildingId: buildingId ? Number(buildingId) : undefined,
    meterType: meterType || undefined,
    limit: 500,
  });
  const rows = sheet.data?.items ?? [];
  const today = todayIST();
  const entry = (id: number) => entries[id] ?? emptyEntry();
  const setEntry = (id: number, p: Partial<EntryRow>) => {
    setEntries(all => ({ ...all, [id]: { ...entry(id), ...p } }));
    setRowErrors(all => {
      const next = { ...all };
      delete next[id];
      return next;
    });
  };
  const meta = useVendorsMeta().data;
  const highFactor = Number(meta?.settings.highConsumptionFactor) || null;
  const preview = (r: RouteRow) =>
    livePreview(
      entry(r.meter.id),
      {
        lastReadingMilli: r.lastReadingMilli,
        lastReadingDate: r.lastReadingDate,
        isFlat: r.meter.unitLabel != null,
        averageConsumptionMilli: r.averageConsumptionMilli,
        highFactor,
      },
      readingDate,
    );
  // BR-21-66: the row flag comes from the server; the society setting (GET /vendors/meta) covers older rows.
  const photoSetting = meta?.settings.readingPhotoRequired ?? false;
  const needsPhoto = (r: RouteRow) => !!r.photoRequired || (photoSetting && !!r.meter.isBillable);
  const rowProblem = (r: RouteRow) => {
    const e = entry(r.meter.id);
    if (e.value.trim() === '') return null;
    return preview(r).problem ?? (needsPhoto(r) && !e.photo ? 'Add a photo of the meter.' : null);
  };
  const filled = rows.filter(r => entry(r.meter.id).value.trim() !== '');
  const blocked = filled.some(r => rowProblem(r));

  const save = async () => {
    setProblem(null);
    if (!readingDate || readingDate > today) return setProblem('The reading date cannot be in the future.');
    if (filled.length === 0) return setProblem('Enter at least one reading.');
    if (filled.length > MAX_READINGS_PER_CALL)
      return setProblem(`Save at most ${MAX_READINGS_PER_CALL} readings at a time.`);
    if (blocked) return setProblem('Fix the rows marked in red first.');
    setBusy(true);
    try {
      const out = await readingsService.record(
        filled.map(r => readingInputOf(r.meter.id, entry(r.meter.id), readingDate)),
      );
      const byMeter = Object.fromEntries(out.map(s => [s.meterId, s]));
      setSaved(byMeter);
      setEntries({});
      setRowErrors({});
      const flagged = out.filter(s => s.flag !== 'NONE').length;
      toast.show(
        `${out.length} ${out.length === 1 ? 'reading' : 'readings'} saved${flagged ? `, ${flagged} flagged for a check` : ''}.`,
      );
      sheet.reload();
      onSaved();
    } catch (e) {
      const errs: Record<number, string> = {};
      if (e instanceof ApiError)
        for (const x of e.errors ?? []) {
          const i = readingIndexOf(x.field);
          if (i != null && filled[i]) errs[filled[i].meter.id] = x.message;
        }
      setRowErrors(errs);
      setProblem(vendorsError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-44">
          <Select
            label="Tower"
            value={buildingId}
            onChange={e => setBuildingId(e.target.value)}
            options={[
              { value: '', label: 'All towers' },
              ...(buildings.data ?? []).map(b => ({ value: String(b.id), label: b.label })),
            ]}
          />
        </div>
        <div className="w-44">
          <Select
            label="Type"
            value={meterType}
            onChange={e => setMeterType(e.target.value as MeterType | '')}
            options={[
              { value: '', label: 'All types' },
              ...METER_TYPES.map(t => ({ value: t, label: METER_TYPE_LABEL[t] })),
            ]}
          />
        </div>
        <div className="w-44">
          <Input
            label="Reading date"
            type="date"
            max={today}
            value={readingDate}
            onChange={e => setReadingDate(e.target.value)}
          />
        </div>
      </div>
      {problem && (
        <Alert tone="bad" className="my-3">
          {problem}
        </Alert>
      )}

      {sheet.error ? (
        <ErrorState
          error={sheet.error}
          action={
            <Button size="sm" onClick={sheet.reload}>
              Try again
            </Button>
          }
        />
      ) : sheet.loading ? (
        <div aria-busy="true" aria-label="Loading">
          {[0, 1, 2].map(i => (
            <div key={i} className="skeleton mb-2 h-14 w-full" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState title="No active meters here" text="Pick another tower or type, or add meters first." />
      ) : (
        <ul className="mt-3 grid gap-2" aria-label="Route sheet">
          {rows.map(r => {
            const id = r.meter.id;
            const e = entry(id);
            const p = preview(r);
            const uom = METER_UOM_LABEL[r.meter.uom];
            const done = saved[id];
            const error = rowErrors[id] ?? rowProblem(r) ?? p.problem;
            // The server multiplies the meter difference by the meter multiplier (README 3.7); a reset gives the
            // consumption directly.
            const mult = Number(r.meter.multiplier ?? '1') || 1;
            const liveMilli =
              p.consumptionMilli != null && e.readingType !== 'RESET'
                ? Math.round(p.consumptionMilli * mult)
                : p.consumptionMilli;
            return (
              <li
                key={id}
                data-testid={`route-${id}`}
                className="rounded-[14px] border border-white/80 bg-white/60 p-3"
              >
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-[9rem]">
                    <p className="font-semibold">{r.meter.meterCode}</p>
                    <p className="text-[12.5px] text-muted">
                      {r.meter.unitLabel ?? (r.meter.meterType ? METER_TYPE_LABEL[r.meter.meterType] : '')}
                    </p>
                  </div>
                  <div className="min-w-[8rem] text-[13px]">
                    <p className="text-muted">Last</p>
                    <p>
                      {milliWithUom(r.lastReadingMilli, r.meter.uom)}
                      {r.lastReadingDate && (
                        <span className="block text-[12px] text-muted">{shortDate(r.lastReadingDate)}</span>
                      )}
                      {r.averageConsumptionMilli != null && (
                        <span className="block text-[12px] text-muted">
                          Usual use {milliWithUom(r.averageConsumptionMilli, r.meter.uom)}
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="w-36">
                    <Input
                      label={`New reading (${uom})`}
                      aria-label={`New reading for ${r.meter.meterCode}`}
                      inputMode="decimal"
                      value={e.value}
                      onChange={ev => setEntry(id, { value: ev.target.value })}
                    />
                  </div>
                  <div className="w-36">
                    <Select
                      label="Kind"
                      aria-label={`Kind of reading for ${r.meter.meterCode}`}
                      value={e.readingType}
                      onChange={ev => setEntry(id, { readingType: ev.target.value as ReadingType })}
                      options={(Object.keys(TYPE_LABEL) as ReadingType[]).map(k => ({
                        value: k,
                        label: TYPE_LABEL[k],
                      }))}
                    />
                  </div>
                  <PhotoButton
                    meterCode={r.meter.meterCode}
                    required={needsPhoto(r)}
                    photo={e.photo}
                    onChange={photo => setEntry(id, { photo })}
                  />
                  <div className="min-w-[8rem] text-[13px]" aria-live="polite">
                    <p className="text-muted">Consumption</p>
                    <p data-testid={`consumption-${id}`} className="font-semibold">
                      {done && !e.value
                        ? milliWithUom(done.consumptionMilli, r.meter.uom)
                        : liveMilli != null
                          ? milliWithUom(liveMilli, r.meter.uom)
                          : '-'}
                    </p>
                    {p.hint === 'HIGH' && <Chip tone="bad">High use</Chip>}
                    {p.hint === 'ZERO' && <Chip tone="warn">Zero use</Chip>}
                    {done && !e.value && (
                      <span className="flex flex-wrap gap-1">
                        <Chip tone="ok">Saved</Chip>
                        {done.flag !== 'NONE' && (
                          <Chip tone={READING_FLAG_CHIP[done.flag][1]}>
                            {READING_FLAG_CHIP[done.flag][0]}
                          </Chip>
                        )}
                      </span>
                    )}
                  </div>
                </div>
                {e.readingType === 'RESET' && (
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <Input
                      label={`Consumption since last reading (${uom})`}
                      inputMode="decimal"
                      value={e.resetConsumption}
                      onChange={ev => setEntry(id, { resetConsumption: ev.target.value })}
                    />
                    <Input
                      label="Reset reason"
                      maxLength={300}
                      value={e.resetReason}
                      hint="10 to 300 characters, for example the meter rolled over."
                      onChange={ev => setEntry(id, { resetReason: ev.target.value })}
                    />
                  </div>
                )}
                {e.value.trim() !== '' && (
                  <div className="mt-2">
                    <Input
                      label="Note"
                      aria-label={`Note for ${r.meter.meterCode}`}
                      maxLength={300}
                      value={e.note}
                      onChange={ev => setEntry(id, { note: ev.target.value })}
                    />
                  </div>
                )}
                {error && (
                  <p role="alert" className="mt-1 text-[12.5px] font-medium text-bad">
                    {error}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {rows.length > 0 && (
        <div className="sticky bottom-0 mt-3 flex items-center justify-end gap-3 bg-white/70 py-2">
          <span className="text-[13px] text-muted">
            {filled.length} of {rows.length} filled
          </span>
          <Button loading={busy} disabled={filled.length === 0} onClick={save}>
            Save readings
          </Button>
        </div>
      )}
    </div>
  );
}

/** One meter photo (purpose `WORK_PHOTO`, camera on phones); BR-21-66 may require it for billable meters. */
function PhotoButton({
  meterCode,
  required,
  photo,
  onChange,
}: {
  meterCode: string;
  required: boolean;
  photo: EntryRow['photo'];
  onChange: (p: EntryRow['photo']) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const can = fileUploadAvailable();
  if (photo)
    return (
      <div className="text-[13px]">
        <p className="text-muted">Photo</p>
        <span className="inline-flex items-center gap-1 rounded-full bg-white/70 px-2.5 py-1 text-[12px]">
          <span className="max-w-[7rem] truncate">{photo.name}</span>
          <button
            type="button"
            aria-label={`Remove photo for ${meterCode}`}
            className="font-bold"
            onClick={() => onChange(null)}
          >
            ×
          </button>
        </span>
      </div>
    );
  return (
    <label className="text-[13px]">
      <span className="block text-muted">{required ? 'Photo (required)' : 'Photo'}</span>
      <span className="inline-flex h-9 cursor-pointer items-center rounded-full bg-white/70 px-3 font-semibold text-navy">
        {busy ? 'Uploading…' : 'Add photo'}
      </span>
      <input
        type="file"
        className="sr-only"
        aria-label={`Photo for ${meterCode}`}
        accept={WORK_PHOTO_ACCEPT}
        capture="environment"
        disabled={!can || busy}
        onChange={async ev => {
          const f = ev.target.files?.[0];
          ev.target.value = '';
          if (!f) return;
          setBusy(true);
          setProblem(null);
          try {
            const up = await uploadFile(f, 'WORK_PHOTO');
            onChange({ fileId: up.fileId, name: f.name });
          } catch {
            setProblem('Upload failed.');
          } finally {
            setBusy(false);
          }
        }}
      />
      {problem && <span className="block text-[12px] text-bad">{problem}</span>}
    </label>
  );
}
