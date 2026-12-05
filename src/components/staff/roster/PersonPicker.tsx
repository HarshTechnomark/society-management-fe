'use client';
import { Select } from '@/components/ui/Select';
import { useLoad } from '@/hooks/useLoad';
import { domesticHelpService } from '@/services/staff.helps';
import { staffService } from '@/services/staff.people';
import type { PersonType, StaffCategory, StaffStatus } from '@/types/staff';
import { CATEGORY_LABEL, HELP_TYPE_LABEL } from '../format';

export interface PersonOption {
  id: number;
  name: string;
}

/** The staff (or help) a roster, visit or leave form may pick: ACTIVE people, by name, first 100. */
export function usePeople(
  personType: PersonType = 'STAFF',
  statuses: StaffStatus[] = ['ACTIVE'],
  skip = false,
) {
  return useLoad(
    async () =>
      skip
        ? []
        : personType === 'STAFF'
          ? (
              await staffService.list({ status: statuses, sortBy: 'name', sortOrder: 'asc', limit: 100 })
            ).items.map(s => ({
              id: s.id,
              name: s.name,
              category: s.category as StaffCategory | null,
              label: `${s.name} · ${CATEGORY_LABEL[s.category]}`,
            }))
          : (
              await domesticHelpService.list({
                status: ['ACTIVE'],
                sortBy: 'name',
                sortOrder: 'asc',
                limit: 100,
              })
            ).items.map(h => ({
              id: h.id,
              name: h.name,
              category: null as StaffCategory | null,
              label: `${h.name} · ${HELP_TYPE_LABEL[h.helpType]}`,
            })),
    `${personType}:${statuses.join(',')}:${skip}`,
  );
}

/**
 * A select of people. `fallback` lists people already known on the screen (the roster rows) when the register
 * cannot be read (no `staff.society_staff.view`).
 */
export function PersonPicker({
  personType = 'STAFF',
  value,
  onChange,
  error,
  fallback = [],
  label,
}: {
  personType?: PersonType;
  value: number | null;
  onChange: (id: number | null) => void;
  error?: string | null;
  fallback?: PersonOption[];
  label?: string;
}) {
  const load = usePeople(personType);
  const loaded = load.data ?? [];
  const known = new Set(loaded.map(p => p.id));
  const options = [
    ...loaded.map(p => ({ value: String(p.id), label: p.label })),
    ...fallback.filter(p => !known.has(p.id)).map(p => ({ value: String(p.id), label: p.name })),
  ];
  return (
    <Select
      label={label ?? (personType === 'STAFF' ? 'Staff member' : 'Domestic help')}
      required
      value={value ? String(value) : ''}
      onChange={e => onChange(e.target.value ? Number(e.target.value) : null)}
      error={error}
      hint={load.loading ? 'Loading names…' : undefined}
      options={[{ value: '', label: options.length ? 'Choose…' : 'Nobody to choose' }, ...options]}
    />
  );
}
