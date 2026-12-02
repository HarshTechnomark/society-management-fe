'use client';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { ErrorState } from '@/components/common/ErrorState';
import { ConfirmDialog } from '@/components/setup/ConfirmDialog';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { shortDate } from '@/lib/money';
import { dateTime } from '@/components/approvals/format';
import { parkingSlotsService } from '@/services/parking.slots';
import type { Slot, SlotDetail } from '@/types/parking.slots';
import {
  ALLOTMENT_STATUS_LABEL,
  ALLOTMENT_STATUS_TONE,
  CLASS_LABEL,
  END_REASON_LABEL,
  EV_LABEL,
  SIZE_LABEL,
  SLOT_STATUS_LABEL,
  SLOT_STATUS_TONE,
  STRUCTURE_LABEL,
  TENURE_LABEL,
  TENURE_TONE,
  USAGE_LABEL,
  parkingError,
  plainError,
  rangeText,
} from '../format';

export interface SlotRights {
  canEdit: boolean;
  canDelete: boolean;
  /** `parking.slots.edit` and the allotment feature (not read-only). */
  canAllot: boolean;
}

/** Slot detail with its allotment history (spec 8.2 detail, 11.1 "history drawer per slot") and the slot actions. */
export function SlotDrawer({
  id,
  rights,
  onClose,
  onChanged,
  onEdit,
  onAllot,
}: {
  id: number;
  rights: SlotRights;
  onClose: () => void;
  onChanged: () => void;
  onEdit: (s: SlotDetail) => void;
  onAllot: (s: Slot) => void;
}) {
  const toast = useToast();
  const [tick, setTick] = useState(0);
  const load = useLoad(() => parkingSlotsService.slot(id), `${id}-${tick}`);
  const [ask, setAsk] = useState<'archive' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const s = load.data;

  const act = async (fn: () => Promise<unknown>, done: string, close = false) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      toast.show(done);
      onChanged();
      if (close) onClose();
      else setTick(t => t + 1);
    } catch (e) {
      setError(parkingError(e));
    } finally {
      setBusy(false);
      setAsk(null);
    }
  };

  const allottable =
    !!s && s.status === 'ACTIVE' && (s.slotUsage === 'RESIDENT' || s.slotUsage === 'DIFFERENTLY_ABLED');

  return (
    <Drawer
      open
      onClose={onClose}
      title={s ? `Slot ${s.slotCode}` : 'Slot'}
      size={640}
      footer={
        s && (
          <div className="flex flex-wrap justify-end gap-2">
            {rights.canAllot && allottable && !s.current && !s.offer && (
              <Button size="sm" onClick={() => onAllot(s)}>
                Allot
              </Button>
            )}
            {rights.canEdit && s.status !== 'ARCHIVED' && (
              <Button size="sm" variant="glass" onClick={() => onEdit(s)}>
                Edit
              </Button>
            )}
            {rights.canEdit && s.status === 'ACTIVE' && (
              <Button
                size="sm"
                variant="glass"
                loading={busy}
                onClick={() =>
                  void act(
                    () =>
                      parkingSlotsService.updateSlot(s.id, { status: 'OUT_OF_SERVICE', version: s.version }),
                    `${s.slotCode} marked out of service.`,
                  )
                }
              >
                Mark out of service
              </Button>
            )}
            {rights.canEdit && s.status === 'OUT_OF_SERVICE' && (
              <Button
                size="sm"
                variant="glass"
                loading={busy}
                onClick={() =>
                  void act(
                    () => parkingSlotsService.updateSlot(s.id, { status: 'ACTIVE', version: s.version }),
                    `${s.slotCode} is back in service.`,
                  )
                }
              >
                Back in service
              </Button>
            )}
            {rights.canEdit && s.status === 'ARCHIVED' && (
              <Button
                size="sm"
                variant="glass"
                loading={busy}
                onClick={() =>
                  void act(() => parkingSlotsService.restoreSlot(s.id, s.version), `${s.slotCode} restored.`)
                }
              >
                Restore
              </Button>
            )}
            {rights.canDelete && s.status !== 'ARCHIVED' && (
              <Button size="sm" variant="danger-soft" onClick={() => setAsk('archive')}>
                Archive
              </Button>
            )}
            {rights.canDelete && s.allotments.length === 0 && (
              <Button size="sm" variant="danger-soft" onClick={() => setAsk('delete')}>
                Delete
              </Button>
            )}
          </div>
        )
      }
    >
      {load.error != null ? (
        <ErrorState
          error={plainError(load.error)}
          action={
            <Button size="sm" onClick={load.reload}>
              Try again
            </Button>
          }
        />
      ) : !s ? (
        <div className="skeleton h-48 w-full" aria-busy="true" aria-label="Loading" />
      ) : (
        <>
          {error && <Alert tone="bad">{error}</Alert>}
          <div className="mb-3 flex flex-wrap gap-1.5">
            <Chip tone={SLOT_STATUS_TONE[s.status]}>{SLOT_STATUS_LABEL[s.status] ?? s.status}</Chip>
            <Chip tone="info">{CLASS_LABEL[s.vehicleClass] ?? s.vehicleClass}</Chip>
            <Chip>{USAGE_LABEL[s.slotUsage] ?? s.slotUsage}</Chip>
            {s.isEvCharging && <Chip tone="ok">EV charger</Chip>}
            {s.openViolations > 0 && (
              <Chip tone="bad">
                {s.openViolations} open {s.openViolations === 1 ? 'complaint' : 'complaints'}
              </Chip>
            )}
          </div>
          <dl className="mb-4 grid grid-cols-2 gap-x-4 gap-y-2 text-[14px]">
            <Info label="Structure" value={STRUCTURE_LABEL[s.structureType] ?? s.structureType} />
            <Info label="Covered" value={s.isCovered ? 'Yes' : 'No'} />
            <Info label="Size" value={SIZE_LABEL[s.sizeCategory] ?? s.sizeCategory} />
            <Info label="Level" value={s.levelLabel ?? '-'} />
            <Info label="Location" value={s.location?.pathLabel ?? 'Not set'} />
            <Info label="Parking unit" value={s.parkingUnit?.label ?? 'None'} />
            {s.isEvCharging && s.evChargerType !== undefined && (
              <Info
                label="Charger"
                value={[
                  s.evChargerType ? (EV_LABEL[s.evChargerType] ?? s.evChargerType) : null,
                  s.evRatedKw ? `${s.evRatedKw} kW` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              />
            )}
            {s.notes && <Info label="Notes" value={s.notes} />}
          </dl>
          <section aria-label="Current holder" className="mb-4">
            <h3 className="mb-1 text-[14px] font-bold">Now</h3>
            {s.current ? (
              <p className="text-[14px]">
                <span className="font-semibold">{s.current.unitLabel}</span> ·{' '}
                {TENURE_LABEL[s.current.tenure] ?? s.current.tenure} ·{' '}
                {rangeText(s.current.fromDate, s.current.toDate)}
                {s.current.user && (
                  <span className="block text-[13px] text-muted">
                    Rented to {s.current.user.unitLabel}
                    {s.current.user.toDate ? ` until ${shortDate(s.current.user.toDate)}` : ''}
                  </span>
                )}
              </p>
            ) : (
              <p className="text-[14px] text-muted">Free</p>
            )}
            {s.offer && (
              <p className="mt-1 text-[13.5px]">
                On offer to {s.offer.unitLabel} until {dateTime(s.offer.offerExpiresAt)}
              </p>
            )}
          </section>
          <section aria-label="Allotment history">
            <h3 className="mb-1 text-[14px] font-bold">History</h3>
            {s.allotments.length === 0 ? (
              <p className="text-[14px] text-muted">Never allotted.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {s.allotments.map(a => (
                  <li key={a.id} className="rounded-xl bg-white/50 px-3 py-2 text-[13.5px]">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold">{a.unitLabel ?? 'Guest'}</span>
                      <Chip tone={TENURE_TONE[a.tenure]}>{TENURE_LABEL[a.tenure] ?? a.tenure}</Chip>
                      <Chip tone={ALLOTMENT_STATUS_TONE[a.status]}>
                        {ALLOTMENT_STATUS_LABEL[a.status] ?? a.status}
                      </Chip>
                    </span>
                    <span className="block text-muted">
                      {rangeText(a.fromDate, a.toDate)}
                      {a.endReason ? ` · ${END_REASON_LABEL[a.endReason] ?? a.endReason}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <ConfirmReason
            open={ask === 'archive'}
            title={`Archive slot ${s.slotCode}?`}
            description="An archived slot leaves the register; its code can be used again. You can restore it later."
            confirmLabel="Archive"
            maxLength={300}
            onCancel={() => setAsk(null)}
            onConfirm={reason =>
              act(() => parkingSlotsService.archiveSlot(s.id, s.version, reason), `${s.slotCode} archived.`)
            }
          />
          <ConfirmDialog
            open={ask === 'delete'}
            title={`Delete slot ${s.slotCode}?`}
            description="The slot was never used, so it is removed for good."
            confirmLabel="Delete"
            onCancel={() => setAsk(null)}
            onConfirm={() =>
              act(() => parkingSlotsService.deleteSlot(s.id, s.version), `${s.slotCode} deleted.`, true)
            }
          />
        </>
      )}
    </Drawer>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[12px] font-semibold text-muted">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
