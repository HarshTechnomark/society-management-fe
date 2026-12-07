'use client';
import { useState } from 'react';
import { Pager, useServerList } from '@/components/billing/useServerList';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Segments } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { shortDate } from '@/lib/money';
import { readingsService } from '@/services/vendors.meters';
import {
  METER_TYPES,
  type ApproveResult,
  type MeterType,
  type Reading,
  type ReadingFlag,
  type ReadingStatus,
  type ReadingType,
} from '@/types/vendors';
import {
  METER_TYPE_LABEL,
  METER_UOM_LABEL,
  READING_FLAG_CHIP,
  READING_STATUS_CHIP,
  isStale,
  milliWithUom,
  toMilli,
  vendorsError,
} from '../format';
import type { VendorsCaps } from '../hooks';
import { MAX_RESET_CONSUMPTION_MILLI, REASON_MAX, REASON_MIN } from './meterRules';

type Scope = 'TO_APPROVE' | 'FLAGGED' | 'APPROVED' | 'ALL';
const STATUSES: Record<Scope, ReadingStatus[] | undefined> = {
  TO_APPROVE: ['RECORDED'],
  FLAGGED: undefined,
  APPROVED: ['APPROVED'],
  ALL: undefined,
};
/** Flags shown by the "Flagged" segment (every flag but NONE). */
const FLAGGED: ReadingFlag[] = ['HIGH', 'ZERO'];
const SOURCE_LABEL = { MANUAL: 'Entered', IMPORT: 'Imported', WORK_ORDER: 'Work order' } as const;
type Action = { kind: 'reject' | 'void' | 'delete' | 'edit'; r: Reading };

/** "118 approved. 3 flagged skipped. 1 waiting for an earlier reading. 2 failed." */
export function approveSummary(a: ApproveResult): string {
  const parts = [`${a.approved} approved.`];
  if (a.skippedFlagged)
    parts.push(`${a.skippedFlagged} flagged skipped (tick "Include flagged" to approve them).`);
  if (a.skippedPreviousPending)
    parts.push(`${a.skippedPreviousPending} waiting for an earlier reading of the same meter.`);
  if (a.failed.length) parts.push(`${a.failed.length} could not be approved.`);
  return parts.join(' ');
}

/**
 * S13 readings list (8.9.1) with corrections and anomalies: segments To approve, Flagged (`flag=HIGH,ZERO`), Approved,
 * All; type, flag (anomalies)
 * and date filters; select and "Approve selected" (flagged skipped unless "Include flagged", BR-21-67); Edit,
 * Reject, Delete of the latest recorded reading; Void of an approved, unbilled one (step-up, BR-21-68).
 */
export function ReadingsPanel({ caps, refreshKey }: { caps: VendorsCaps; refreshKey: number }) {
  const toast = useToast();
  const [scope, setScope] = useState<Scope>('TO_APPROVE');
  const [type, setType] = useState<MeterType | ''>('');
  const [flag, setFlag] = useState<ReadingFlag | ''>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [picked, setPicked] = useState<number[]>([]);
  const [includeFlagged, setIncludeFlagged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  // In "Flagged" the Flag filter narrows HIGH,ZERO; "Not flagged" does not apply there.
  const flagFilter: ReadingFlag | ReadingFlag[] | undefined =
    scope === 'FLAGGED' ? (flag && flag !== 'NONE' ? flag : FLAGGED) : flag || undefined;
  const key = `${scope}:${type}:${String(flagFilter ?? '')}:${from}:${to}:${refreshKey}`;
  const list = useServerList(
    page =>
      readingsService
        .list({
          status: STATUSES[scope],
          meterType: type || undefined,
          flag: flagFilter,
          from: from || undefined,
          to: to || undefined,
          sortBy: scope === 'TO_APPROVE' ? 'meterCode' : 'readingDate',
          sortOrder: scope === 'TO_APPROVE' ? 'asc' : 'desc',
          page,
          limit: 50,
        })
        .then(r => ({ items: r.items, pagination: r.pagination ?? null })),
    key,
    50,
  );
  const canEdit = caps.meters.edit;
  const selectable = list.rows.filter(r => r.status === 'RECORDED');
  const allPicked = selectable.length > 0 && selectable.every(r => picked.includes(r.id));
  const toggle = (id: number) => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));
  const done = () => {
    setAction(null);
    setPicked([]);
    list.reload();
  };
  const fail = (e: unknown) => {
    toast.show(vendorsError(e), 'error');
    if (isStale(e)) done();
  };

  const approve = async () => {
    if (picked.length === 0) return;
    setBusy(true);
    setResult(null);
    try {
      const r = await readingsService.approve({ readingIds: picked, includeFlagged });
      setResult(approveSummary(r));
      toast.show(`${r.approved} ${r.approved === 1 ? 'reading' : 'readings'} approved.`);
      done();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <Segments
        label="Readings"
        value={scope}
        onChange={s => {
          setScope(s);
          if (s === 'FLAGGED' && flag === 'NONE') setFlag('');
          setPicked([]);
        }}
        options={[
          { key: 'TO_APPROVE', label: 'To approve' },
          { key: 'FLAGGED', label: 'Flagged' },
          { key: 'APPROVED', label: 'Approved' },
          { key: 'ALL', label: 'All' },
        ]}
      />
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-40">
          <Select
            label="Type"
            value={type}
            onChange={e => setType(e.target.value as MeterType | '')}
            options={[
              { value: '', label: 'All types' },
              ...METER_TYPES.map(t => ({ value: t, label: METER_TYPE_LABEL[t] })),
            ]}
          />
        </div>
        <div className="w-36">
          <Select
            label="Flag"
            value={flag}
            onChange={e => setFlag(e.target.value as ReadingFlag | '')}
            options={[
              { value: '', label: 'Any' },
              { value: 'HIGH', label: 'High' },
              { value: 'ZERO', label: 'Zero' },
              ...(scope === 'FLAGGED' ? [] : [{ value: 'NONE' as const, label: 'Not flagged' }]),
            ]}
          />
        </div>
        <div className="w-40">
          <Input label="From" type="date" value={from} onChange={e => setFrom(e.target.value)} />
        </div>
        <div className="w-40">
          <Input label="To" type="date" value={to} onChange={e => setTo(e.target.value)} />
        </div>
      </div>

      {canEdit && selectable.length > 0 && (
        <div className="my-3 flex flex-wrap items-center gap-3">
          <Checkbox
            label="Select all on this page"
            checked={allPicked}
            onChange={() => setPicked(allPicked ? [] : selectable.map(r => r.id))}
          />
          <Checkbox
            label="Include flagged"
            checked={includeFlagged}
            onChange={e => setIncludeFlagged(e.target.checked)}
          />
          <Button size="sm" loading={busy} disabled={picked.length === 0} onClick={approve}>
            Approve selected{picked.length ? ` (${picked.length})` : ''}
          </Button>
        </div>
      )}
      {result && (
        <Alert tone="info" className="my-3">
          {result}
        </Alert>
      )}

      {list.error ? (
        <ErrorState
          error={list.error}
          action={
            <Button size="sm" onClick={list.reload}>
              Try again
            </Button>
          }
        />
      ) : list.loading ? (
        <div aria-busy="true" aria-label="Loading">
          {[0, 1, 2].map(i => (
            <div key={i} className="skeleton mb-2 h-12 w-full" />
          ))}
        </div>
      ) : list.rows.length === 0 ? (
        <EmptyState
          title={scope === 'TO_APPROVE' ? 'Nothing to approve' : 'No readings here'}
          text="Readings entered on the route sheet or imported show here."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13.5px]" aria-label="Readings">
            <thead className="text-[12px] uppercase tracking-wide text-muted">
              <tr>
                {canEdit && <th className="w-8 py-2" aria-label="Select" />}
                <th className="py-2 pr-3">Meter</th>
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 pr-3">Reading</th>
                <th className="py-2 pr-3">Consumption</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">By</th>
                {canEdit && <th className="py-2" aria-label="Actions" />}
              </tr>
            </thead>
            <tbody>
              {list.rows.map(r => {
                const uom = r.meter?.uom ?? 'UNITS';
                const code = r.meter?.meterCode ?? `#${r.id}`;
                const [sLabel, sTone] = READING_STATUS_CHIP[r.status];
                return (
                  <tr
                    key={r.id}
                    data-testid={`reading-${r.id}`}
                    className="border-t border-black/5 align-top"
                  >
                    {canEdit && (
                      <td className="py-2">
                        {r.status === 'RECORDED' && (
                          <input
                            type="checkbox"
                            aria-label={`Select ${code} ${r.readingDate}`}
                            checked={picked.includes(r.id)}
                            onChange={() => toggle(r.id)}
                          />
                        )}
                      </td>
                    )}
                    <td className="py-2 pr-3">
                      <span className="font-semibold">{code}</span>
                      {r.meter?.unitLabel && (
                        <span className="block text-[12px] text-muted">{r.meter.unitLabel}</span>
                      )}
                    </td>
                    <td className="py-2 pr-3">{shortDate(r.readingDate)}</td>
                    <td className="py-2 pr-3">
                      {milliWithUom(r.readingMilli, uom)}
                      {r.readingType !== 'NORMAL' && (
                        <span className="block text-[12px] text-muted">
                          {r.readingType === 'RESET' ? 'Meter reset' : 'Estimated'}
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-3">
                      {milliWithUom(r.consumptionMilli, uom)}
                      {r.flag !== 'NONE' && (
                        <Chip tone={READING_FLAG_CHIP[r.flag][1]} className="ml-1.5">
                          {READING_FLAG_CHIP[r.flag][0]}
                        </Chip>
                      )}
                    </td>
                    <td className="py-2 pr-3">
                      <Chip tone={sTone}>{sLabel}</Chip>
                      {r.billedAt && <span className="block text-[12px] text-muted">Billed</span>}
                    </td>
                    <td className="py-2 pr-3 text-[12.5px]">
                      {r.recordedBy?.name ?? '-'}
                      <span className="block text-muted">
                        {SOURCE_LABEL[r.source]}
                        {r.hasPhoto ? ' · photo' : ''}
                      </span>
                    </td>
                    {canEdit && (
                      <td className="py-2">
                        <div className="flex flex-wrap justify-end gap-1">
                          {r.status === 'RECORDED' && (
                            <>
                              <Button
                                size="xs"
                                variant="ghost"
                                aria-label={`Edit reading ${code} ${r.readingDate}`}
                                onClick={() => setAction({ kind: 'edit', r })}
                              >
                                Edit
                              </Button>
                              <Button
                                size="xs"
                                variant="danger-soft"
                                aria-label={`Reject reading ${code} ${r.readingDate}`}
                                onClick={() => setAction({ kind: 'reject', r })}
                              >
                                Reject
                              </Button>
                              <Button
                                size="xs"
                                variant="ghost"
                                aria-label={`Delete reading ${code} ${r.readingDate}`}
                                onClick={() => setAction({ kind: 'delete', r })}
                              >
                                Delete
                              </Button>
                            </>
                          )}
                          {r.status === 'APPROVED' && !r.billedAt && (
                            <Button
                              size="xs"
                              variant="danger-soft"
                              aria-label={`Void reading ${code} ${r.readingDate}`}
                              onClick={() => setAction({ kind: 'void', r })}
                            >
                              Void
                            </Button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pager pagination={list.pagination} page={list.page} onPage={list.setPage} />

      {(action?.kind === 'reject' || action?.kind === 'void') && (
        <ConfirmReason
          open
          title={`${action.kind === 'reject' ? 'Reject' : 'Void'} the reading of ${action.r.meter?.meterCode ?? ''} on ${shortDate(action.r.readingDate)}?`}
          description={
            action.kind === 'void'
              ? 'The meter goes back to its previous reading. You will be asked to confirm it is you.'
              : 'Only the latest reading of a meter can be rejected.'
          }
          confirmLabel={action.kind === 'reject' ? 'Reject' : 'Void'}
          minLength={REASON_MIN}
          maxLength={REASON_MAX}
          onCancel={() => setAction(null)}
          onConfirm={async reason => {
            const body = { reason, version: action.r.version };
            try {
              if (action.kind === 'reject') await readingsService.reject(action.r.id, body);
              else await readingsService.void(action.r.id, body);
              toast.show(action.kind === 'reject' ? 'Reading rejected.' : 'Reading voided.');
              done();
            } catch (e) {
              fail(e);
            }
          }}
        />
      )}
      {action?.kind === 'delete' && (
        <Modal
          open
          onClose={() => setAction(null)}
          title={`Delete the reading of ${action.r.meter?.meterCode ?? ''} on ${shortDate(action.r.readingDate)}?`}
          description="Only the latest recorded reading of a meter can be deleted."
          footer={
            <>
              <Button variant="ghost" onClick={() => setAction(null)}>
                Keep
              </Button>
              <Button
                variant="danger"
                onClick={async () => {
                  try {
                    await readingsService.remove(action.r.id, { version: action.r.version });
                    toast.show('Reading deleted.');
                    done();
                  } catch (e) {
                    fail(e);
                  }
                }}
              >
                Delete
              </Button>
            </>
          }
        >
          <p className="text-[14px]">
            {milliWithUom(action.r.readingMilli, action.r.meter?.uom ?? 'UNITS')} will be removed.
          </p>
        </Modal>
      )}
      {action?.kind === 'edit' && (
        <EditReadingDialog r={action.r} onClose={() => setAction(null)} onDone={done} />
      )}
    </div>
  );
}

/** 8.9.3 PATCH of the latest recorded reading (BR-21-64, 67). */
export function EditReadingDialog({
  r,
  onClose,
  onDone,
}: {
  r: Reading;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const uom = r.meter?.uom ?? 'UNITS';
  const [value, setValue] = useState(String(r.readingMilli / 1000));
  const [kind, setKind] = useState<ReadingType>(r.readingType);
  const [consumption, setConsumption] = useState(String(r.consumptionMilli / 1000));
  const [resetReason, setResetReason] = useState('');
  const [note, setNote] = useState(r.note ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setProblem(null);
    const v = toMilli(value);
    if (v == null) return setProblem('Enter the reading with up to 3 decimals.');
    const c = kind === 'RESET' ? toMilli(consumption) : null;
    if (kind === 'RESET') {
      if (c == null || c > MAX_RESET_CONSUMPTION_MILLI)
        return setProblem('Enter the consumption for a meter reset.');
      const n = resetReason.trim().length;
      if (n < REASON_MIN || n > REASON_MAX)
        return setProblem('Give the reset reason (10 to 300 characters).');
    }
    if (note.trim().length > 300) return setProblem('Note: at most 300 characters.');
    setBusy(true);
    try {
      await readingsService.update(r.id, {
        ...(v !== r.readingMilli ? { readingMilli: v } : {}),
        ...(kind !== r.readingType ? { readingType: kind } : {}),
        ...(kind === 'RESET' ? { consumptionMilli: c ?? 0, resetReason: resetReason.trim() } : {}),
        ...(note.trim() !== (r.note ?? '') ? { note: note.trim() } : {}),
        version: r.version,
      });
      toast.show('Reading saved.');
      onDone();
    } catch (e) {
      setProblem(vendorsError(e));
      if (isStale(e)) onDone();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Edit the reading of ${r.meter?.meterCode ?? ''} on ${shortDate(r.readingDate)}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} onClick={submit}>
            Save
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
          label={`Reading (${METER_UOM_LABEL[uom]})`}
          inputMode="decimal"
          value={value}
          onChange={e => setValue(e.target.value)}
        />
        <Select
          label="Kind"
          value={kind}
          onChange={e => setKind(e.target.value as ReadingType)}
          options={[
            { value: 'NORMAL', label: 'Normal' },
            { value: 'ESTIMATED', label: 'Estimated' },
            { value: 'RESET', label: 'Meter reset' },
          ]}
        />
        {kind === 'RESET' && (
          <>
            <Input
              label={`Consumption (${METER_UOM_LABEL[uom]})`}
              inputMode="decimal"
              value={consumption}
              onChange={e => setConsumption(e.target.value)}
            />
            <Input
              label="Reset reason"
              maxLength={300}
              value={resetReason}
              onChange={e => setResetReason(e.target.value)}
            />
          </>
        )}
        <Input label="Note" maxLength={300} value={note} onChange={e => setNote(e.target.value)} />
      </div>
    </Modal>
  );
}
