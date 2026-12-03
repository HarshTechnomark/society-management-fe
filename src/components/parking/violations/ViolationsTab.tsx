'use client';
import { useCallback, useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Gate } from '@/components/setup/Gate';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { cx } from '@/components/ui/cx';
import { PERMISSIONS } from '@/constants/permissions';
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { parkingViolationsService as svc } from '@/services/parking.violations';
import {
  VIOLATION_STATUSES,
  VIOLATION_TYPES,
  type ViolationInput,
  type ViolationListQuery,
  type ViolationStatus,
  type ViolationType,
} from '@/types/parking.violations';
import { inr } from '@/lib/money';
import { FEATURE, SOURCE_LABEL, STATUS_CHIP, TYPE_LABEL, ageText, placeText, violationError } from './format';
import { OffendersPanel } from './OffendersPanel';
import { ViolationDrawer } from './ViolationDrawer';
import { ViolationForm } from './ViolationForm';

const P = PERMISSIONS.parking.violations;
const PAGE = 20;
type StatusFilter = 'OPEN' | 'RESOLVED' | 'DISMISSED' | 'ALL';
const STATUS_FILTER: Record<StatusFilter, ViolationStatus[] | undefined> = {
  OPEN: undefined, // the API default: every non-final status
  RESOLVED: ['RESOLVED'],
  DISMISSED: ['DISMISSED'],
  ALL: [...VIOLATION_STATUSES],
};

/**
 * 11.1 admin **Violations** tab (FE-C). Self-contained: FE-A's `(admin)/parking` shell renders it as the
 * "Violations" tab. Filters (status, type, dates, plate), cards, the detail drawer and the Repeat offenders sub-view.
 */
export function ViolationsTab() {
  return (
    <Gate view={P.view} feature={FEATURE.fines} readable title="parking violations">
      <Inner />
    </Gate>
  );
}

function Inner() {
  const [view, setView] = useState<'list' | 'offenders'>('list');
  const [status, setStatus] = useState<StatusFilter>('OPEN');
  const [type, setType] = useState<ViolationType | ''>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [regNo, setRegNo] = useState('');
  const [unit, setUnit] = useState<{ id: number; label: string } | null>(null);
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<number | null>(null);
  const [recording, setRecording] = useState(false);
  const canCreate = usePermission(P.create);
  const writable = useFeature(FEATURE.fines);
  const premium = useFeature(FEATURE.repeatOffenders);

  const query: ViolationListQuery = {
    status: STATUS_FILTER[status],
    violationType: type || undefined,
    from: from || undefined,
    to: to || undefined,
    regNo: regNo.trim().length >= 2 ? regNo.trim() : undefined,
    offenderUnitId: unit?.id,
    page,
    limit: PAGE,
  };
  const key = JSON.stringify(query);
  const list = useLoad(() => svc.list(query), key);
  const reset = () => setPage(1);
  const pages = list.data?.pagination?.totalPages ?? 1;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Violations view" className="flex gap-1 rounded-full bg-white/50 p-1">
          {(['list', 'offenders'] as const).map(v => (
            <button
              key={v}
              role="tab"
              aria-selected={view === v}
              className={cx(
                'rounded-full px-3 py-1.5 text-[13px] font-semibold',
                view === v ? 'bg-navy text-white' : 'text-ink',
              )}
              onClick={() => setView(v)}
            >
              {v === 'list' ? 'Violations' : 'Repeat offenders'}
              {v === 'offenders' && !premium ? ' (Premium)' : ''}
            </button>
          ))}
        </div>
        <div className="flex-1" />
        {canCreate && writable && view === 'list' && (
          <Button onClick={() => setRecording(true)}>Record violation</Button>
        )}
      </div>

      {view === 'offenders' ? (
        <OffendersPanel
          onPickUnit={(id, label) => {
            setUnit({ id, label });
            setStatus('ALL');
            reset();
            setView('list');
          }}
        />
      ) : (
        <>
          <div className="mb-3 grid gap-2 sm:grid-cols-5" aria-label="Filters">
            <Select
              label="Status"
              value={status}
              onChange={e => {
                setStatus(e.target.value as StatusFilter);
                reset();
              }}
              options={[
                { value: 'OPEN', label: 'Open' },
                { value: 'RESOLVED', label: 'Resolved' },
                { value: 'DISMISSED', label: 'Dismissed' },
                { value: 'ALL', label: 'All' },
              ]}
            />
            <Select
              label="Type"
              value={type}
              onChange={e => {
                setType(e.target.value as ViolationType | '');
                reset();
              }}
              options={[
                { value: '', label: 'All types' },
                ...VIOLATION_TYPES.map(t => ({ value: t, label: TYPE_LABEL[t] })),
              ]}
            />
            <Input
              label="From"
              type="date"
              value={from}
              onChange={e => {
                setFrom(e.target.value);
                reset();
              }}
            />
            <Input
              label="To"
              type="date"
              value={to}
              onChange={e => {
                setTo(e.target.value);
                reset();
              }}
            />
            <Input
              label="Vehicle number"
              value={regNo}
              autoCapitalize="characters"
              onChange={e => {
                setRegNo(e.target.value.toUpperCase());
                reset();
              }}
            />
          </div>
          {unit && (
            <p className="mb-3">
              <button
                type="button"
                className="rounded-full bg-white/70 px-3 py-1 text-[13px]"
                aria-label={`Clear flat ${unit.label}`}
                onClick={() => {
                  setUnit(null);
                  reset();
                }}
              >
                Flat {unit.label} ×
              </button>
            </p>
          )}
          {list.loading ? (
            <div className="grid gap-2">
              <div className="skeleton h-20 w-full" />
              <div className="skeleton h-20 w-full" />
            </div>
          ) : list.error ? (
            <ErrorState error={list.error} action={<Button onClick={list.reload}>Try again</Button>} />
          ) : !list.data?.items.length ? (
            <EmptyState title="No parking complaints. Good news." />
          ) : (
            <ul aria-label="Violations" className="grid gap-2">
              {list.data.items.map(v => {
                const [label, tone] = STATUS_CHIP[v.status];
                return (
                  <li key={v.id}>
                    <button
                      type="button"
                      onClick={() => setOpenId(v.id)}
                      aria-label={`Open ${v.violationNo}`}
                      className="flex w-full flex-wrap items-center gap-3 rounded-2xl bg-white/60 p-3 text-left hover:bg-white/80"
                    >
                      <span
                        aria-hidden
                        className="grid h-12 w-14 shrink-0 place-items-center rounded-xl bg-black/5 text-center text-[11.5px] leading-tight text-muted"
                      >
                        {v.photoCount} {v.photoCount === 1 ? 'photo' : 'photos'}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-bold">
                          {TYPE_LABEL[v.violationType]} · {v.regNoDisplay ?? v.regNo ?? 'Plate not read'}
                        </span>
                        <span className="block text-[13px] text-muted">
                          {v.violationNo} · {placeText(v)} ·{' '}
                          {v.offenderUnit ? `Flat ${v.offenderUnit.label}` : 'Flat not known'}
                          {v.reporter
                            ? ` · by ${v.reporter.name ?? SOURCE_LABEL[v.reporter.source]}${v.reporter.unitLabel ? ` (${v.reporter.unitLabel})` : ''}`
                            : ''}
                          {v.finePaise !== null ? ` · fined ${inr(v.finePaise)}` : ''}
                        </span>
                      </span>
                      <span className="text-[12.5px] text-muted">{ageText(v.createdAt)}</span>
                      <Chip tone={tone}>{label}</Chip>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {pages > 1 && (
            <div className="mt-3 flex items-center justify-center gap-2 text-[13px]">
              <Button size="xs" variant="glass" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
                Previous
              </Button>
              <span>
                Page {page} of {pages}
              </span>
              <Button size="xs" variant="glass" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>
                Next
              </Button>
            </div>
          )}
        </>
      )}

      <ViolationDrawer id={openId} onClose={() => setOpenId(null)} onChanged={list.reload} />
      {recording && <RecordDialog onClose={() => setRecording(false)} onDone={list.reload} />}
    </div>
  );
}

/** "Record violation" (8.14, admin source): camera upload, plate, slot or place. */
function RecordDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const slotSearch = useCallback((q: string) => svc.slotOptions(q), []);
  const submit = async (input: ViolationInput) => {
    setBusy(true);
    setError(null);
    try {
      const r = await svc.create(input);
      toast.show(
        r.merged
          ? `Added to the open report ${r.violationNo}`
          : `${r.violationNo} recorded${r.offenderUnitLabel ? `, flat ${r.offenderUnitLabel} told` : ''}`,
        'success',
      );
      onDone();
      onClose();
    } catch (e) {
      setError(violationError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Record violation" wide>
      <ViolationForm
        types={VIOLATION_TYPES}
        slotSearch={slotSearch}
        busy={busy}
        submitLabel="Record"
        serverError={error}
        onSubmit={submit}
        onCancel={onClose}
      />
    </Modal>
  );
}
