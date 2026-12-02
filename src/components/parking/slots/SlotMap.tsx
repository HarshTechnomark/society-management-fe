'use client';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadState } from '@/components/visitors/common';
import { useLoad } from '@/hooks/useLoad';
import { parkingSlotsService } from '@/services/parking.slots';
import type { MapSlot, Occupancy, ParkingMap } from '@/types/parking.slots';
import { OCCUPANCY_LABEL, plainError } from '../format';
import { PlaceSelect, type PlaceOption } from './pickers';

const PIN: Record<Occupancy, string> = {
  FREE: 'bg-[#dcefe5] text-[#14583a] border-[#1f8a5b]',
  ALLOTTED: 'bg-[#d8ebf3] text-[#0a4a63] border-[#0a4a63]',
  GUEST: 'bg-[#f6e6c9] text-[#6f4200] border-[#c98a1b]',
  OUT_OF_SERVICE: 'bg-[#e8e4dc] text-[#5b5650] border-[#8d877e]',
};
/** A letter on each pin, so the state never relies on colour alone. */
const MARK: Record<Occupancy, string> = { FREE: 'F', ALLOTTED: 'A', GUEST: 'G', OUT_OF_SERVICE: 'X' };

/** Slot pins of one location (spec 11.1 "Map toggle", Premium `parking.parking_map`, 8.2 `GET /parking/map`). */
export function SlotMap({
  places,
  locationNodeId,
  onLocation,
  onOpen,
}: {
  places: PlaceOption[];
  locationNodeId: number | null;
  onLocation: (id: number | null) => void;
  onOpen: (slotId: number) => void;
}) {
  return (
    <div>
      <div className="max-w-sm">
        <PlaceSelect
          label="Show the map of"
          value={locationNodeId}
          onChange={onLocation}
          places={places}
          anyLabel="Choose a floor or area"
        />
      </div>
      {locationNodeId == null ? (
        <EmptyState title="Choose a floor or area to see its slots on the map." />
      ) : (
        <MapOf id={locationNodeId} onOpen={onOpen} />
      )}
    </div>
  );
}

function MapOf({ id, onOpen }: { id: number; onOpen: (slotId: number) => void }) {
  const load = useLoad(() => parkingSlotsService.map(id), id);
  return (
    <LoadState
      load={{ ...load, error: load.error == null ? null : plainError(load.error) }}
      feature="Parking map"
      rows={3}
      empty={{ title: 'No slots at this place yet.' }}
      isEmpty={(m: ParkingMap) => m.slots.length === 0}
    >
      {m => <MapBody map={m} onOpen={onOpen} />}
    </LoadState>
  );
}

function MapBody({ map, onOpen }: { map: ParkingMap; onOpen: (slotId: number) => void }) {
  const placed = map.slots.filter(s => s.mapX != null && s.mapY != null);
  const loose = map.slots.filter(s => s.mapX == null || s.mapY == null);
  return (
    <div>
      <ul className="mb-2 flex flex-wrap gap-3 text-[12.5px]" aria-label="Map legend">
        {(Object.keys(PIN) as Occupancy[]).map(o => (
          <li key={o} className="flex items-center gap-1.5">
            <span
              className={`inline-flex h-5 w-5 items-center justify-center rounded border text-[11px] font-bold ${PIN[o]}`}
            >
              {MARK[o]}
            </span>
            {OCCUPANCY_LABEL[o]}
          </li>
        ))}
      </ul>
      <div
        role="group"
        aria-label={`Map of ${map.location.pathLabel}`}
        className="relative mb-3 aspect-[16/9] w-full overflow-hidden rounded-2xl border border-[var(--line)] bg-white/50"
      >
        {placed.map(s => (
          <Pin key={s.id} s={s} onOpen={onOpen} />
        ))}
      </div>
      {loose.length > 0 && (
        <div>
          <p className="mb-1 text-[13px] font-semibold">Not placed on the map yet</p>
          <ul className="flex flex-wrap gap-1.5">
            {loose.map(s => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => onOpen(s.id)}
                  className={`rounded border px-2 py-0.5 text-[12.5px] font-semibold ${PIN[s.occupancy]}`}
                  aria-label={`${s.slotCode}, ${OCCUPANCY_LABEL[s.occupancy]}`}
                >
                  {MARK[s.occupancy]} {s.slotCode}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Pin({ s, onOpen }: { s: MapSlot; onOpen: (slotId: number) => void }) {
  const left = Math.min(100, Math.max(0, (s.mapX ?? 0) / 100));
  const top = Math.min(100, Math.max(0, (s.mapY ?? 0) / 100));
  return (
    <button
      type="button"
      onClick={() => onOpen(s.id)}
      aria-label={`${s.slotCode}, ${OCCUPANCY_LABEL[s.occupancy]}${s.isEvCharging ? ', EV charger' : ''}`}
      title={`${s.slotCode} · ${OCCUPANCY_LABEL[s.occupancy]}`}
      style={{ left: `${left}%`, top: `${top}%` }}
      className={`absolute -translate-x-1/2 -translate-y-1/2 rounded border px-1.5 py-0.5 text-[11px] font-bold ${PIN[s.occupancy]}`}
    >
      {MARK[s.occupancy]} {s.slotCode}
      {s.isEvCharging ? ' ⚡' : ''}
    </button>
  );
}
