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

const INCIDENT_HANDLER = 'security.incidents.edit';

/**
 * Incident assignees (spec 8.9, BR ASSIGNEE_NOT_ELIGIBLE): active members whose role holds `security.incidents.edit`.
 * `GET /members` has no permission filter, so the roles in use are read (`GET /roles`, then `GET /roles/:id` for the
 * keys) and the members are kept by role. Per-member grants are not visible here; the server still checks.
 */
async function incidentHandlers(): Promise<GuardPerson[]> {
  const [roles, members] = await Promise.all([
    accessControlService.roles(),
    accessControlService.members({ status: 'ACTIVE', sortBy: 'name', limit: 100 }),
  ]);
  const inUse = roles.data.filter(r => r.memberCount > 0);
  const withKeys = await Promise.all(
    inUse.map(r => (r.permissionKeys ? Promise.resolve(r) : accessControlService.role(r.id))),
  );
  const eligible = new Set(withKeys.filter(r => r.permissionKeys?.includes(INCIDENT_HANDLER)).map(r => r.id));
  return members.data.filter(m => eligible.has(m.role.id)).map(m => ({ userId: m.userId, name: m.name }));
}

export function useAssignees(enabled: boolean): GuardPerson[] {
  const load = useLoad(
    () =>
      enabled ? incidentHandlers().catch(() => [] as GuardPerson[]) : Promise.resolve([] as GuardPerson[]),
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
