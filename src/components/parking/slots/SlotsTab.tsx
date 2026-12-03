'use client';
import { useState } from 'react';
import { Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Kpi, LoadState, Pager, Table, cardTd, cardTr } from '@/components/visitors/common';
import { useLoad } from '@/hooks/useLoad';
import { parkingSlotsService } from '@/services/parking.slots';
import {
  SLOT_USAGES,
  STRUCTURE_TYPES,
  VEHICLE_CLASSES,
  type ParkingSummary,
  type Slot,
  type SlotDetail,
  type SlotListQuery,
  type SlotUsage,
  type StructureType,
  type VehicleClass,
} from '@/types/parking.slots';
import {
  CLASS_SHORT,
  SLOT_STATUS_LABEL,
  SLOT_STATUS_TONE,
  STRUCTURE_LABEL,
  TENURE_LABEL,
  TENURE_TONE,
  USAGE_LABEL,
  optionsOf,
  plainError,
} from '../format';
import { BulkSlotsDialog } from './BulkSlotsDialog';
import { PlaceSelect, usePlaces } from './pickers';
import { SlotDrawer, type SlotRights } from './SlotDrawer';
import { SlotEditor } from './SlotEditor';
import { SlotMap } from './SlotMap';
import type { SlotFormPlan } from './slotForm';

export interface SlotsTabProps extends SlotRights {
  /** `parking.slots.create` and `parking.parking_structure` in the plan (not read-only). */
  canCreate: boolean;
  /** Premium features: EV fields and the map toggle. */
  plan: SlotFormPlan;
  /** `parking.parking_map` readable: the List / Map toggle. */
  mapView: boolean;
  /** Opens the Allot drawer of the Allotments tab for this slot. */
  onAllot: (s: Slot) => void;
}

interface Filters {
  view: 'current' | 'archived';
  vehicleClass: VehicleClass | '';
  slotUsage: SlotUsage | '';
  structureType: StructureType | '';
  locationNodeId: number | null;
  allotted: '' | 'true' | 'false';
  q: string;
}
const initial: Filters = {
  view: 'current',
  vehicleClass: '',
  slotUsage: '',
  structureType: '',
  locationNodeId: null,
  allotted: '',
  q: '',
};

export function slotQuery(f: Filters, page: number): SlotListQuery {
  return {
    page,
    limit: 25,
    status: f.view === 'archived' ? ['ARCHIVED'] : ['ACTIVE', 'OUT_OF_SERVICE'],
    vehicleClass: f.vehicleClass || undefined,
    slotUsage: f.slotUsage || undefined,
    structureType: f.structureType || undefined,
    locationNodeId: f.locationNodeId ?? undefined,
    allotted: f.allotted === '' ? undefined : f.allotted === 'true',
    q: f.q.trim() || undefined,
  };
}

/** Summary tiles (spec 11.1): total, allotted, free and out of service by class, plus the EV count on Premium. */
export function SummaryTiles({ summary, evCount }: { summary: ParkingSummary; evCount: number | null }) {
  return (
    <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4" role="group" aria-label="Slot summary">
      <Kpi label="Slots in all" value={summary.total} />
      {VEHICLE_CLASSES.map(c => {
        const k = summary.byClass[c];
        return (
          <div key={c} className="glass p-4" data-testid={`class-${c}`}>
            <p className="text-[26px] font-bold leading-tight">{k.total}</p>
            <p className="text-[13px] text-muted">
              {CLASS_SHORT[c]}: {k.allotted} allotted · {k.free} free
              {k.outOfService > 0 ? ` · ${k.outOfService} out of service` : ''}
            </p>
          </div>
        );
      })}
      {evCount != null ? (
        <Kpi label="EV charging slots" value={evCount} />
      ) : (
        <Kpi label="Guest slots occupied" value={`${summary.guest.occupied} of ${summary.guest.total}`} />
      )}
    </div>
  );
}

/** Admin › Parking › Slots (spec 11.1). */
export function SlotsTab(props: SlotsTabProps) {
  const { canCreate, canEdit, plan, mapView, onAllot } = props;
  const places = usePlaces();
  const [f, setF] = useState<Filters>(initial);
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [mode, setMode] = useState<'list' | 'map'>('list');
  const [mapAt, setMapAt] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [editing, setEditing] = useState<SlotDetail | 'new' | null>(null);
  const [bulk, setBulk] = useState(false);
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => {
    setF(x => ({ ...x, [k]: v }));
    setPage(1);
  };
  const query = slotQuery(f, page);
  const list = useLoad(() => parkingSlotsService.slots(query), `${JSON.stringify(query)}-${tick}`);
  const summary = useLoad(() => parkingSlotsService.summary(), `summary-${tick}`);
  const ev = useLoad(
    () =>
      plan.ev
        ? parkingSlotsService
            .slots({ isEvCharging: true, status: ['ACTIVE', 'OUT_OF_SERVICE'], limit: 1 })
            .then(r => r.total)
            .catch(() => null)
        : Promise.resolve(null),
    `ev-${plan.ev}-${tick}`,
  );
  const changed = () => setTick(t => t + 1);
  const filtered =
    f.vehicleClass || f.slotUsage || f.structureType || f.locationNodeId != null || f.allotted || f.q.trim();

  const addButtons = canCreate ? (
    <span className="flex flex-wrap gap-2">
      <Button size="sm" onClick={() => setEditing('new')}>
        Add slot
      </Button>
      <Button size="sm" variant="glass" onClick={() => setBulk(true)}>
        Bulk add
      </Button>
    </span>
  ) : undefined;

  return (
    <div>
      {summary.data && <SummaryTiles summary={summary.data} evCount={ev.data ?? null} />}
      {!summary.data && summary.loading && (
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4" aria-busy="true" aria-label="Loading">
          {[0, 1, 2, 3].map(i => (
            <div key={i} className="skeleton h-[74px] w-full" />
          ))}
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="flex flex-wrap gap-2">
          <Segments
            label="Which slots"
            options={[
              { key: 'current' as const, label: 'In use' },
              { key: 'archived' as const, label: 'Archived' },
            ]}
            value={f.view}
            onChange={k => set('view', k)}
          />
          {mapView && (
            <Segments
              label="Show as"
              options={[
                { key: 'list' as const, label: 'List' },
                { key: 'map' as const, label: 'Map' },
              ]}
              value={mode}
              onChange={setMode}
            />
          )}
        </span>
        {addButtons}
      </div>
      {mode === 'map' && mapView ? (
        <SlotMap places={places} locationNodeId={mapAt} onLocation={setMapAt} onOpen={setOpen} />
      ) : (
        <>
          <div
            className="mb-3 grid grid-cols-2 gap-x-3 md:grid-cols-3 lg:grid-cols-6"
            role="group"
            aria-label="Filters"
          >
            <Select
              label="Class"
              value={f.vehicleClass}
              onChange={e => set('vehicleClass', e.target.value as Filters['vehicleClass'])}
              options={[{ value: '', label: 'All' }, ...optionsOf(CLASS_SHORT, VEHICLE_CLASSES)]}
            />
            <Select
              label="Usage"
              value={f.slotUsage}
              onChange={e => set('slotUsage', e.target.value as Filters['slotUsage'])}
              options={[{ value: '', label: 'All' }, ...optionsOf(USAGE_LABEL, SLOT_USAGES)]}
            />
            <Select
              label="Structure"
              value={f.structureType}
              onChange={e => set('structureType', e.target.value as Filters['structureType'])}
              options={[{ value: '', label: 'All' }, ...optionsOf(STRUCTURE_LABEL, STRUCTURE_TYPES)]}
            />
            <PlaceSelect
              value={f.locationNodeId}
              onChange={v => set('locationNodeId', v)}
              places={places}
              anyLabel="All"
            />
            <Select
              label="Allotted today"
              value={f.allotted}
              onChange={e => set('allotted', e.target.value as Filters['allotted'])}
              options={[
                { value: '', label: 'All' },
                { value: 'true', label: 'Allotted' },
                { value: 'false', label: 'Free' },
              ]}
            />
            <Input
              label="Search code"
              value={f.q}
              onChange={e => set('q', e.target.value)}
              placeholder="B1-0"
              maxLength={20}
            />
          </div>
          <LoadState
            load={{ ...list, error: list.error == null ? null : plainError(list.error) }}
            feature="Parking"
            isEmpty={d => d.items.length === 0}
            empty={
              f.view === 'archived'
                ? { title: 'No archived slots' }
                : filtered
                  ? { title: 'No slot matches these filters' }
                  : {
                      title: 'No slots yet. Add your basement, stilt and open slots.',
                      action: addButtons,
                    }
            }
          >
            {d => (
              <>
                <Table
                  caption="Parking slots"
                  cards
                  head={['Code', 'Structure', 'Class', 'Usage', 'Location', 'Current flat', 'Status']}
                >
                  {d.items.map(s => (
                    <tr key={s.id} className={cardTr}>
                      <td className={cardTd} data-label="Code">
                        <button
                          type="button"
                          className="font-semibold text-navy underline"
                          onClick={() => setOpen(s.id)}
                        >
                          {s.slotCode}
                        </button>
                        {s.isEvCharging && <span className="ml-1 text-[12px]">EV</span>}
                      </td>
                      <td className={cardTd} data-label="Structure">
                        {STRUCTURE_LABEL[s.structureType] ?? s.structureType}
                        {s.levelLabel ? ` · ${s.levelLabel}` : ''}
                      </td>
                      <td className={cardTd} data-label="Class">
                        {CLASS_SHORT[s.vehicleClass] ?? s.vehicleClass}
                      </td>
                      <td className={cardTd} data-label="Usage">
                        {USAGE_LABEL[s.slotUsage] ?? s.slotUsage}
                      </td>
                      <td className={cardTd} data-label="Location">
                        {s.location?.pathLabel ?? '-'}
                      </td>
                      <td className={cardTd} data-label="Current flat">
                        {s.current ? (
                          <span className="inline-flex flex-wrap items-center gap-1">
                            {s.current.unitLabel}
                            <Chip tone={TENURE_TONE[s.current.tenure]}>
                              {TENURE_LABEL[s.current.tenure] ?? s.current.tenure}
                            </Chip>
                            {s.current.user && (
                              <span className="text-[12.5px] text-muted">
                                used by {s.current.user.unitLabel}
                              </span>
                            )}
                          </span>
                        ) : s.onOffer ? (
                          <span className="inline-flex flex-wrap items-center gap-1">
                            <span className="text-muted">Free</span>
                            <Chip tone="info">On offer</Chip>
                          </span>
                        ) : (
                          <span className="text-muted">Free</span>
                        )}
                      </td>
                      <td className={cardTd} data-label="Status">
                        <Chip tone={SLOT_STATUS_TONE[s.status]}>
                          {SLOT_STATUS_LABEL[s.status] ?? s.status}
                        </Chip>
                      </td>
                    </tr>
                  ))}
                </Table>
                <Pager page={page} totalPages={d.totalPages} onPage={setPage} label="Pages of slots" />
              </>
            )}
          </LoadState>
        </>
      )}
      {open !== null && (
        <SlotDrawer
          id={open}
          rights={props}
          onClose={() => setOpen(null)}
          onChanged={changed}
          onEdit={s => {
            setOpen(null);
            setEditing(s);
          }}
          onAllot={s => {
            setOpen(null);
            onAllot(s);
          }}
        />
      )}
      {editing !== null && (canEdit || editing === 'new') && (
        <SlotEditor
          slot={editing === 'new' ? null : editing}
          plan={plan}
          places={places}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            changed();
          }}
        />
      )}
      {bulk && (
        <BulkSlotsDialog
          places={places}
          onClose={() => setBulk(false)}
          onDone={() => {
            setBulk(false);
            changed();
          }}
        />
      )}
    </div>
  );
}
