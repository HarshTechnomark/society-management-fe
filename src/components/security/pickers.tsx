'use client';
import { useMemo } from 'react';
import { flattenSpots, type Spot } from '@/components/helpdesk/admin/pickers';
import { Select } from '@/components/ui/Select';
import { useLoad } from '@/hooks/useLoad';
import { accessControlService } from '@/services/access-control.service';
import { societySetupService } from '@/services/society-setup.service';
import type { LocationNode } from '@/types/societySetup';

export interface Gate {
  id: number;
  name: string;
}

/** Active gates: AREA nodes with `areaType = 'GATE'` of the module 08 location tree. */
export function gatesOf(tree: LocationNode[]): Gate[] {
  const out: Gate[] = [];
  const walk = (n: LocationNode) => {
    if (n.nodeType === 'AREA' && n.areaType === 'GATE' && n.status !== 'ARCHIVED')
      out.push({ id: n.id, name: n.name });
    n.children.forEach(walk);
  };
  tree.forEach(walk);
  return out;
}

/** The location tree once per screen: gates and every pickable place. */
export function usePlaces(): { gates: Gate[]; spots: Spot[]; loading: boolean } {
  const load = useLoad(
    () => societySetupService.locations({ status: 'ACTIVE' }).catch(() => [] as LocationNode[]),
    'security-locations',
  );
  const gates = useMemo(() => gatesOf(load.data ?? []), [load.data]);
  const spots = useMemo(() => flattenSpots(load.data ?? []), [load.data]);
  return { gates, spots, loading: load.loading };
}

export interface GuardPerson {
  userId: number;
  name: string;
}

/** Guards are active members with a gate-scope role (BR-17-5); module 03 `GET /members?scope=gate`. */
export function useGuards(enabled = true): { guards: GuardPerson[]; loading: boolean; error: unknown } {
  const load = useLoad(
    () =>
      enabled
        ? accessControlService
            .members({ scope: 'gate', status: 'ACTIVE', sortBy: 'name', limit: 100 })
            .then(r => r.data.map(m => ({ userId: m.userId, name: m.name })))
        : Promise.resolve([] as GuardPerson[]),
    `guards-${enabled}`,
  );
  return { guards: load.data ?? [], loading: load.loading, error: load.error };
}

/** Holders of `security.incidents.edit` can be incident assignees; the server checks (ASSIGNEE_NOT_ELIGIBLE). */
export function useAssignees(enabled: boolean): GuardPerson[] {
  const load = useLoad(
    () =>
      enabled
        ? accessControlService
            .members({ status: 'ACTIVE', sortBy: 'name', limit: 100 })
            .then(r => r.data.map(m => ({ userId: m.userId, name: m.name })))
            .catch(() => [] as GuardPerson[])
        : Promise.resolve([] as GuardPerson[]),
    `assignees-${enabled}`,
  );
  return load.data ?? [];
}

export function GateSelect({
  gates,
  value,
  onChange,
  label = 'Gate',
  emptyLabel = 'No fixed gate (roving)',
  error,
}: {
  gates: Gate[];
  value: string;
  onChange: (v: string) => void;
  label?: string;
  emptyLabel?: string;
  error?: string;
}) {
  return (
    <Select
      label={label}
      value={value}
      onChange={e => onChange(e.target.value)}
      error={error}
      options={[
        { value: '', label: emptyLabel },
        ...gates.map(g => ({ value: String(g.id), label: g.name })),
      ]}
    />
  );
}

export function PlaceSelect({
  spots,
  value,
  onChange,
  label = 'Place',
  emptyLabel = 'Choose a place',
  error,
}: {
  spots: Spot[];
  value: string;
  onChange: (v: string) => void;
  label?: string;
  emptyLabel?: string;
  error?: string;
}) {
  return (
    <Select
      label={label}
      value={value}
      onChange={e => onChange(e.target.value)}
      error={error}
      options={[
        { value: '', label: emptyLabel },
        ...spots.map(s => ({ value: String(s.id), label: s.label })),
      ]}
    />
  );
}
