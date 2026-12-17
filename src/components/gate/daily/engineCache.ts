/**
 * The 27.3 engine's extra cache readers (`EngineCacheReader`: vehicles, staff cards) and `refreshVehicles()`, used
 * when the running engine has them. An engine without them (the fake engine of older tests) gives empty caches.
 */
import type { VehicleCacheItem } from '@/lib/gate/engine/net';
import type { StaffCard } from '@/lib/gate/engine/refCache';
import type { GateCacheReader, GateEngine } from '@/lib/gate/engine.types';
import type { StaffPerson } from './types';

type Extra = Partial<{
  vehicles(): Promise<VehicleCacheItem[]>;
  staffCards(): Promise<(StaffCard & { stale: boolean })[]>;
  rememberStaffCard(card: StaffCard): Promise<void>;
  markStaffStale(personType: string, personId: number): Promise<void>;
}>;

const reader = (engine: GateEngine) => engine.getCache() as GateCacheReader & Extra;

export const cachedVehicles = (engine: GateEngine): Promise<VehicleCacheItem[]> =>
  reader(engine).vehicles?.() ?? Promise.resolve([]);

export async function refreshVehicles(engine: GateEngine): Promise<void> {
  const e = engine as GateEngine & { refreshVehicles?: (o?: { full?: boolean }) => Promise<void> };
  await e.refreshVehicles?.();
}

/** Cached person cards (BR-27-17), newest use first. */
export async function cachedStaff(engine: GateEngine): Promise<StaffPerson[]> {
  const list = (await reader(engine).staffCards?.()) ?? [];
  return list as unknown as StaffPerson[];
}

/** Keeps a card from the server (LRU 500, 14 days in the engine). */
export async function rememberStaff(engine: GateEngine, card: StaffPerson): Promise<void> {
  await reader(engine).rememberStaffCard?.(card as unknown as StaffCard);
}
