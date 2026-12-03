'use client';
import { useEffect, useMemo, useState } from 'react';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useLoad } from '@/hooks/useLoad';
import { parkingSlotsService } from '@/services/parking.slots';
import { societySetupService } from '@/services/society-setup.service';
import type { LocationNode } from '@/types/societySetup';
import type { Slot, VehicleClass } from '@/types/parking.slots';
import { CLASS_SHORT, TENURE_LABEL, rangeText } from '../format';

export interface PlaceOption {
  id: number;
  label: string;
}

/** Active FLOOR and AREA nodes with their path ("Tower A / Basement 1"), the places a slot may sit (BR-19-4). */
export function placesOf(roots: LocationNode[]): PlaceOption[] {
  const out: PlaceOption[] = [];
  const walk = (nodes: LocationNode[], path: string[]) => {
    for (const n of nodes) {
      const here = [...path, n.name];
      if ((n.nodeType === 'FLOOR' || n.nodeType === 'AREA') && n.status !== 'ARCHIVED')
        out.push({ id: n.id, label: n.pathLabel || here.join(' / ') });
      walk(n.children ?? [], here);
    }
  };
  walk(roots, []);
  return out;
}

/** The society's parking places; an empty list when locations cannot be read. */
export function usePlaces() {
  const load = useLoad(
    () =>
      societySetupService
        .locations({ status: 'ACTIVE' })
        .then(placesOf)
        .catch(() => [] as PlaceOption[]),
    'parking-places',
  );
  return load.data ?? [];
}

export function PlaceSelect({
  label = 'Location',
  value,
  onChange,
  places,
  anyLabel = 'Not set',
  error,
  required,
}: {
  label?: string;
  value: number | null;
  onChange: (id: number | null) => void;
  places: PlaceOption[];
  anyLabel?: string;
  error?: string;
  required?: boolean;
}) {
  return (
    <Select
      label={label}
      value={value == null ? '' : String(value)}
      onChange={e => onChange(e.target.value ? Number(e.target.value) : null)}
      error={error}
      required={required}
      options={[
        { value: '', label: anyLabel },
        ...places.map(p => ({ value: String(p.id), label: p.label })),
      ]}
    />
  );
}

/** "A-1203 · Owned · 1 Nov 2026 to open-ended", "Free · on offer" (held by a waitlist offer) or "Free". */
export const holderText = (s: Slot) =>
  s.current
    ? `${s.current.unitLabel} · ${TENURE_LABEL[s.current.tenure] ?? s.current.tenure} · ${rangeText(
        s.current.fromDate,
        s.current.toDate,
      )}`
    : s.onOffer
      ? 'Free · on offer'
      : 'Free';

/** Finds an active slot by typing its code (`GET /parking/slots?q=`), then picking it from the matches. */
export function SlotPicker({
  label,
  value,
  onChange,
  vehicleClass,
  allotted,
  exclude,
  error,
}: {
  label: string;
  value: Slot | null;
  onChange: (s: Slot | null) => void;
  vehicleClass?: VehicleClass;
  allotted?: boolean;
  exclude?: number;
  error?: string;
}) {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);
  const key = JSON.stringify({ q, vehicleClass, allotted });
  const found = useLoad(
    () =>
      q
        ? parkingSlotsService
            .slots({ q, status: ['ACTIVE'], vehicleClass, allotted, limit: 20 })
            .then(r => r.items)
        : Promise.resolve([] as Slot[]),
    key,
  );
  const options = useMemo(() => (found.data ?? []).filter(s => s.id !== exclude), [found.data, exclude]);
  if (value)
    return (
      <div className="mb-4 flex flex-col gap-1">
        <span className="text-[13px] font-semibold">{label}</span>
        <span className="flex min-h-11 flex-wrap items-center gap-2 text-[14.5px]">
          <Chip tone="info">{value.slotCode}</Chip>
          <span className="text-[13px] text-muted">
            {CLASS_SHORT[value.vehicleClass]} · {holderText(value)}
          </span>
          <button
            type="button"
            className="text-[13px] font-semibold text-navy underline"
            onClick={() => {
              onChange(null);
              setText('');
            }}
          >
            Change slot
          </button>
        </span>
        {error && (
          <p role="alert" className="text-[12.5px] font-medium text-bad">
            {error}
          </p>
        )}
      </div>
    );
  return (
    <div className="mb-4">
      <Input
        label={label}
        placeholder="Type a slot code, for example B1-045"
        value={text}
        onChange={e => setText(e.target.value)}
        error={error}
        autoComplete="off"
      />
      {q && !found.loading && (
        <Select
          label="Matching slots"
          value=""
          onChange={e => {
            const s = options.find(o => String(o.id) === e.target.value);
            if (s) onChange(s);
          }}
          options={[
            { value: '', label: options.length ? 'Pick a slot' : 'No slot matches' },
            ...options.map(o => ({ value: String(o.id), label: `${o.slotCode} · ${holderText(o)}` })),
          ]}
        />
      )}
    </div>
  );
}
