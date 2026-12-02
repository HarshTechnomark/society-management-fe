'use client';
import { useState } from 'react';
import { Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Select } from '@/components/ui/Select';
import { LoadState, Pager, Table, cardTd, cardTr } from '@/components/visitors/common';
import { useLoad } from '@/hooks/useLoad';
import { shortDate } from '@/lib/money';
import { parkingSlotsService } from '@/services/parking.slots';
import {
  CHARGE_MODES,
  VEHICLE_CLASSES,
  type AllotmentListQuery,
  type AllotmentStatus,
  type ChargeMode,
  type Slot,
  type Tenure,
  type VehicleClass,
} from '@/types/parking.slots';
import {
  ALLOTMENT_STATUS_LABEL,
  ALLOTMENT_STATUS_TONE,
  CHARGE_MODE_LABEL,
  CLASS_SHORT,
  TENURE_LABEL,
  TENURE_TONE,
  chargeText,
  optionsOf,
  plainError,
} from '../format';
import { AllotDrawer } from './AllotDrawer';
import { AllotmentDrawer } from './AllotmentDrawer';
import { ChargesCheck } from './ChargesCheck';

export interface AllotmentsTabProps {
  /** `parking.slots.edit` and `parking.slot_allotment` in the plan (not read-only). */
  canEdit: boolean;
  /** `parking.parking_charges` readable: charge column and the Charges check. */
  charges: boolean;
  /** `parking.parking_charges` writable: charge fields on Allot and Edit charge. */
  chargesWrite: boolean;
  /** `parking.slot_swap_rental_marketplace`: RENTED tenure and Swap. */
  marketplace: boolean;
  /** A slot sent from the Slots tab to allot; cleared with `onAllotHandled`. */
  allotSlot?: Slot | null;
  onAllotHandled?: () => void;
}

const STATUS_SETS: Record<'current' | 'past' | 'all', AllotmentStatus[]> = {
  current: ['SCHEDULED', 'ACTIVE'],
  past: ['ENDED', 'CANCELLED'],
  all: ['SCHEDULED', 'ACTIVE', 'ENDED', 'CANCELLED'],
};

/** Admin › Parking › Allotments (spec 11.1) with the "Charges check" sub-view (8.10). */
export function AllotmentsTab({
  canEdit,
  charges,
  chargesWrite,
  marketplace,
  allotSlot,
  onAllotHandled,
}: AllotmentsTabProps) {
  const [view, setView] = useState<'list' | 'charges'>('list');
  const [status, setStatus] = useState<'current' | 'past' | 'all'>('current');
  const [tenure, setTenure] = useState<Tenure | ''>('');
  const [vehicleClass, setVehicleClass] = useState<VehicleClass | ''>('');
  const [chargeMode, setChargeMode] = useState<ChargeMode | ''>('');
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const [allotting, setAllotting] = useState(false);
  const allotOpen = allotting || !!allotSlot;
  const query: AllotmentListQuery = {
    page,
    limit: 25,
    status: STATUS_SETS[status],
    tenure: tenure ? [tenure] : undefined,
    vehicleClass: vehicleClass || undefined,
    chargeMode: charges && chargeMode ? chargeMode : undefined,
  };
  const list = useLoad(() => parkingSlotsService.allotments(query), `${JSON.stringify(query)}-${tick}`);
  const filter =
    <T,>(fn: (v: T) => void) =>
    (v: T) => {
      fn(v);
      setPage(1);
    };
  const closeAllot = () => {
    setAllotting(false);
    onAllotHandled?.();
  };
  const allotButton = canEdit ? (
    <Button size="sm" onClick={() => setAllotting(true)}>
      Allot
    </Button>
  ) : undefined;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {charges ? (
          <Segments
            label="Allotments view"
            options={[
              { key: 'list' as const, label: 'Allotments' },
              { key: 'charges' as const, label: 'Charges check' },
            ]}
            value={view}
            onChange={setView}
          />
        ) : (
          <span />
        )}
        {view === 'list' && allotButton}
      </div>
      {view === 'charges' && charges ? (
        <ChargesCheck />
      ) : (
        <>
          <div className="mb-3 grid grid-cols-2 gap-x-3 md:grid-cols-4" role="group" aria-label="Filters">
            <Select
              label="Status"
              value={status}
              onChange={e => filter(setStatus)(e.target.value as typeof status)}
              options={[
                { value: 'current', label: 'Active and scheduled' },
                { value: 'past', label: 'Ended and cancelled' },
                { value: 'all', label: 'All' },
              ]}
            />
            <Select
              label="Tenure"
              value={tenure}
              onChange={e => filter(setTenure)(e.target.value as Tenure | '')}
              options={[
                { value: '', label: 'All' },
                ...optionsOf(TENURE_LABEL, ['OWNED', 'SOCIETY_ALLOTTED', 'RENTED'] as const),
              ]}
            />
            <Select
              label="Class"
              value={vehicleClass}
              onChange={e => filter(setVehicleClass)(e.target.value as VehicleClass | '')}
              options={[{ value: '', label: 'All' }, ...optionsOf(CLASS_SHORT, VEHICLE_CLASSES)]}
            />
            {charges && (
              <Select
                label="Charge"
                value={chargeMode}
                onChange={e => filter(setChargeMode)(e.target.value as ChargeMode | '')}
                options={[{ value: '', label: 'All' }, ...optionsOf(CHARGE_MODE_LABEL, CHARGE_MODES)]}
              />
            )}
          </div>
          <LoadState
            load={{ ...list, error: list.error == null ? null : plainError(list.error) }}
            feature="Slot allotment"
            isEmpty={d => d.items.length === 0}
            empty={{ title: 'No allotments yet', action: status === 'current' ? allotButton : undefined }}
          >
            {d => (
              <>
                <Table
                  caption="Allotments"
                  cards
                  head={['Slot', 'Flat', 'Tenure', 'From', 'To', ...(charges ? ['Charge'] : []), 'Status']}
                >
                  {d.items.map(a => (
                    <tr key={a.id} className={cardTr}>
                      <td className={cardTd} data-label="Slot">
                        <button
                          type="button"
                          className="font-semibold text-navy underline"
                          onClick={() => setOpen(a.id)}
                          aria-label={`Open allotment of ${a.slot.slotCode} to ${a.unit?.label ?? 'guest'}`}
                        >
                          {a.slot.slotCode}
                        </button>
                      </td>
                      <td className={cardTd} data-label="Flat">
                        {a.unit?.label ?? '-'}
                      </td>
                      <td className={cardTd} data-label="Tenure">
                        <Chip tone={TENURE_TONE[a.tenure]}>{TENURE_LABEL[a.tenure] ?? a.tenure}</Chip>
                      </td>
                      <td className={cardTd} data-label="From">
                        {shortDate(a.fromDate)}
                      </td>
                      <td className={cardTd} data-label="To">
                        {a.toDate ? shortDate(a.toDate) : 'Open'}
                      </td>
                      {charges && (
                        <td className={cardTd} data-label="Charge">
                          {chargeText(a.chargeMode, a.monthlyChargePaise)}
                        </td>
                      )}
                      <td className={cardTd} data-label="Status">
                        <Chip tone={ALLOTMENT_STATUS_TONE[a.status]}>
                          {ALLOTMENT_STATUS_LABEL[a.status] ?? a.status}
                        </Chip>
                      </td>
                    </tr>
                  ))}
                </Table>
                <Pager page={page} totalPages={d.totalPages} onPage={setPage} label="Pages of allotments" />
              </>
            )}
          </LoadState>
        </>
      )}
      {open !== null && (
        <AllotmentDrawer
          id={open}
          rights={{ canEdit, charges: chargesWrite, swap: marketplace }}
          onClose={() => setOpen(null)}
          onChanged={() => setTick(t => t + 1)}
        />
      )}
      {allotOpen && canEdit && (
        <AllotDrawer
          slot={allotSlot ?? null}
          plan={{ charges: chargesWrite, rental: marketplace }}
          onClose={closeAllot}
          onDone={() => {
            closeAllot();
            setTick(t => t + 1);
          }}
        />
      )}
    </div>
  );
}
