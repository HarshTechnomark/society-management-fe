/**
 * The encrypted reference cache (spec 27 BR-27-13 to BR-27-18, 6.3, 7.3): `ref` rows are chunks of ≤ 500 records,
 * each sealed with `sa_gate_key` (AAD `ref:<dataset>:<chunk>`). Bootstrap full or delta (BR-27-15), the vehicle cache
 * (BR-27-16), staff cards with LRU 500 / 14 days (BR-27-17) and the guard tiles. A tampered chunk is dropped and the
 * next bootstrap is full (T27-32). A failed refresh never clears data.
 */
import type {
  BootstrapBlacklistItem,
  BootstrapInsideItem,
  BootstrapResult,
  BootstrapUnit,
  ConsoleConfig,
  GateVisitorSettings,
  GuardTile,
} from '@/types/gate';
import { openRecord, sealRecord } from '../crypto';
import {
  getMeta,
  REF_CHUNK_SIZE,
  refId,
  setMeta,
  type MetaKey,
  type MetaValues,
  type RefDataset,
  type RefRecord,
} from '../db';
import type { CachedPass, DeviceFacts, GateCacheReader, InsideNowItem, RevokedPass } from '../engine.types';
import { HOUR_MS } from '../state';
import { itemsWith, openSecret, type Core } from './core';
import type { VehicleCacheItem } from './net';

/** BR-27-15: a cache older than this is refreshed in full. */
export const FULL_AFTER_MS = 24 * HOUR_MS;
export const STAFF_MAX = 500;
export const STAFF_MAX_AGE_MS = 14 * 24 * HOUR_MS;
const GUARD_TILES = '__guardTiles';
export const SCHEMA_VERSION = 1;

/** A staff / help person card kept for offline search (module 20 8.23). */
export interface StaffCard {
  personType: string;
  personId: number;
  name: string;
  [extra: string]: unknown;
}
interface StaffRow {
  card: StaffCard;
  usedAt: number;
  stale: boolean;
}
const staffKey = (c: Pick<StaffCard, 'personType' | 'personId'>) => `${c.personType}:${c.personId}`;

/** Reader of this engine: the contract's `GateCacheReader` plus the vehicle and staff caches (27.5 screens). */
export interface EngineCacheReader extends GateCacheReader {
  vehicles(): Promise<VehicleCacheItem[]>;
  staffCards(): Promise<(StaffCard & { stale: boolean })[]>;
  rememberStaffCard(card: StaffCard): Promise<void>;
  markStaffStale(personType: string, personId: number): Promise<void>;
  saveGuardTiles(tiles: GuardTile[]): Promise<void>;
}

export interface RefCache {
  reader: EngineCacheReader;
  read<T>(ds: RefDataset): Promise<T[]>;
  bootstrap(full?: boolean): Promise<{ full: boolean; generatedAt: number }>;
  refreshVehicles(full?: boolean): Promise<void>;
  /** Forgets decrypted copies (after a wipe). */
  forget(): void;
  /** True when a chunk failed to decrypt since the last full bootstrap. */
  needsFull(): boolean;
}

export function createRefCache(core: Core): RefCache {
  const mem = new Map<RefDataset, unknown[]>();
  let corrupt = false;

  async function read<T>(ds: RefDataset): Promise<T[]> {
    const hit = mem.get(ds);
    if (hit) return hit as T[];
    const key = await core.keyIfAny();
    if (!key) return [];
    const rows = (await core.db.getAll('ref', { index: 'dataset', only: ds })).sort(
      (a, b) => a.chunk - b.chunk,
    );
    const out: T[] = [];
    const bad: string[] = [];
    for (const r of rows) {
      try {
        out.push(...(await openRecord<T[]>(key, 'ref', r.id, r.sealed)));
      } catch {
        bad.push(r.id);
      }
    }
    if (bad.length) {
      corrupt = true;
      await core.db.write(['ref'], async tx => {
        for (const id of bad) await tx.delete('ref', id);
      });
    }
    mem.set(ds, out);
    return out;
  }

  async function seal(ds: RefDataset, records: unknown[]): Promise<RefRecord[]> {
    const key = await core.key();
    const out: RefRecord[] = [];
    for (let i = 0, chunk = 0; i < records.length; i += REF_CHUNK_SIZE, chunk++) {
      const part = records.slice(i, i + REF_CHUNK_SIZE);
      const id = refId(ds, chunk);
      out.push({
        id,
        dataset: ds,
        chunk,
        count: part.length,
        updatedAt: core.wall(),
        sealed: await sealRecord(key, 'ref', id, part),
      });
    }
    return out;
  }

  /** Replaces whole datasets and writes meta values in ONE transaction (sealed before it). */
  async function write(sets: Partial<Record<RefDataset, unknown[]>>, meta: Partial<MetaValues> = {}) {
    const sealed = new Map<RefDataset, RefRecord[]>();
    for (const [ds, recs] of Object.entries(sets) as [RefDataset, unknown[]][])
      sealed.set(ds, await seal(ds, recs));
    await core.db.write(['ref', 'meta'], async tx => {
      for (const [ds, rows] of sealed) {
        for (const old of await tx.getAll('ref', { index: 'dataset', only: ds }))
          await tx.delete('ref', old.id);
        for (const r of rows) await tx.put('ref', r);
      }
      for (const [k, v] of Object.entries(meta) as [MetaKey, MetaValues[MetaKey]][])
        if (v !== undefined) await setMeta(tx, k, v);
    });
    for (const [ds, recs] of Object.entries(sets) as [RefDataset, unknown[]][]) mem.set(ds, recs);
  }

  // ------------------------------------------------------------ bootstrap (BR-27-15)

  async function bootstrap(fullAsked = false) {
    const lastAt = (await getMeta(core.db, 'lastBootstrapAt')) ?? null;
    const salt = (await getMeta(core.db, 'offlineSalt')) ?? null;
    const schema = (await getMeta(core.db, 'schemaVersion')) ?? null;
    let full =
      fullAsked ||
      corrupt ||
      lastAt === null ||
      core.now() - lastAt >= FULL_AFTER_MS ||
      schema !== SCHEMA_VERSION;
    let res: BootstrapResult = await core.net.bootstrap(full ? undefined : new Date(lastAt!).toISOString());
    if (!full && res.offlineSalt !== salt) {
      full = true; // the stored code hashes no longer match the new daily salt
      res = await core.net.bootstrap(undefined);
    }
    const generatedAt = Date.parse(res.generatedAt) || core.now();

    const oldPasses = full ? [] : await read<CachedPass>('passes');
    const keepLocal = new Map((await read<CachedPass>('passes')).map(p => [p.id, p]));
    const revoked = new Set(res.revokedPassIds ?? []);
    const fresh = (res.passes ?? []).map((p): CachedPass => {
      const old = keepLocal.get(p.id);
      // local admits the server now counts are no longer "local" (BR-27-47)
      const caught = old ? Math.max(0, p.entriesUsed - old.entriesUsed) : 0;
      return {
        ...p,
        entriesUsedLocal: old ? Math.max(0, old.entriesUsedLocal - caught) : 0,
        lastUsedDateLocal: old?.lastUsedDateLocal ?? null,
      };
    });
    const freshIds = new Set(fresh.map(p => p.id));
    const passes = [...oldPasses.filter(p => !freshIds.has(p.id)), ...fresh].filter(
      p => !revoked.has(p.id) && p.status === 'ACTIVE',
    );

    // a cancelled pass keeps its code hash (same salt only), so the offline check can say "cancelled" (BR-27-47)
    const hashOf = new Map<number, string | null>();
    for (const p of [...oldPasses, ...fresh])
      if (revoked.has(p.id) || p.status === 'CANCELLED') hashOf.set(p.id, p.codeHashOffline ?? null);
    const oldRevoked = full ? [] : await read<RevokedPass>('revoked');
    const byId = new Map(oldRevoked.map(r => [r.passId, r]));
    for (const id of new Set([...revoked, ...hashOf.keys()]))
      byId.set(id, { passId: id, codeHashOffline: hashOf.get(id) ?? byId.get(id)?.codeHashOffline ?? null });
    const revokedAll = [...byId.values()].slice(-5_000);

    const removedBl = new Set(res.removedBlacklistIds ?? []);
    const freshBl = res.blacklist ?? [];
    const freshBlIds = new Set(freshBl.map(b => b.id));
    const oldBl = full ? [] : await read<BootstrapBlacklistItem>('blacklist');
    const blacklist = [...oldBl.filter(b => !freshBlIds.has(b.id) && !removedBl.has(b.id)), ...freshBl];

    const insideNow = (res.insideNow ?? []).map((i: BootstrapInsideItem): InsideNowItem => ({
      entryId: i.entryId,
      clientEventId: null,
      visitorName: i.visitorName,
      unitLabel: i.unitLabel,
      checkedInAt: i.checkedInAt,
    }));

    await write(
      {
        units: res.units ?? [],
        gates: res.gates ?? [],
        settings: res.settings ? [res.settings] : [],
        passes,
        revoked: revokedAll,
        blacklist,
        insideNow,
        moves: res.moveRequests ?? [],
        renovations: res.renovationPermits ?? [],
      },
      {
        lastBootstrapAt: generatedAt,
        offlineSalt: res.offlineSalt,
        passPublicKey: res.passPublicKey,
        societyId: res.society?.id,
        societyName: res.society?.name,
        timezone: res.society?.timezone,
        schemaVersion: SCHEMA_VERSION,
      } as Partial<MetaValues>,
    );
    corrupt = false;
    return { full, generatedAt };
  }

  // ------------------------------------------------------------ vehicles (BR-27-16)

  async function refreshVehicles(fullAsked = false) {
    const since = fullAsked ? undefined : ((await getMeta(core.db, 'vehiclesSince')) ?? undefined);
    const feed = await core.net.vehicles(since);
    const regOf = (v: VehicleCacheItem) => (v.regNo ?? '').toUpperCase();
    let items: VehicleCacheItem[];
    if (feed.full || !since) items = feed.items.filter(v => !v.deleted);
    else {
      const map = new Map((await read<VehicleCacheItem>('vehicles')).map(v => [regOf(v), v]));
      for (const v of feed.items) {
        if (v.deleted) map.delete(regOf(v));
        else map.set(regOf(v), v);
      }
      items = [...map.values()];
    }
    const meta: Partial<MetaValues> = { vehiclesSince: feed.serverTime };
    if (feed.full || !since) meta.vehiclesFullAt = Date.parse(feed.serverTime) || core.now();
    await write({ vehicles: items.map(({ deleted: _d, ...v }) => v) }, meta);
  }

  // ------------------------------------------------------------ staff cards (BR-27-17)

  async function staffRows(): Promise<StaffRow[]> {
    const cut = core.now() - STAFF_MAX_AGE_MS;
    return (await read<StaffRow>('staff')).filter(r => r.usedAt >= cut);
  }

  // ------------------------------------------------------------ reader

  const facts = async (): Promise<DeviceFacts | null> => {
    const g = <K extends MetaKey>(k: K) => getMeta(core.db, k);
    const deviceId = await g('deviceId');
    const societyId = await g('societyId');
    if (deviceId == null || societyId == null) return null;
    return {
      deviceId,
      societyId,
      societyName: (await g('societyName')) ?? '',
      timezone: (await g('timezone')) ?? 'Asia/Kolkata',
      gateId: (await g('gateId')) ?? null,
      gateName: (await g('gateName')) ?? null,
      passPublicKey: (await g('passPublicKey')) ?? '',
      offlineSalt: (await g('offlineSalt')) ?? null,
    };
  };

  /** Inside Now = server rows + local entries not applied yet, minus queued exits (BR-27-46). */
  async function insideNow(): Promise<InsideNowItem[]> {
    const server = await read<InsideNowItem>('insideNow');
    const queued = await itemsWith(core, ['PENDING', 'SENDING', 'HELD']);
    const units = new Map((await read<BootstrapUnit>('units')).map(u => [u.id, u.label]));
    const exitedIds = new Set<number>();
    const exitedCids = new Set<string>();
    const local: InsideNowItem[] = [];
    for (const rec of queued) {
      if (rec.type === 'VISITOR_ENTRY_EXIT' || rec.type === 'VISITOR_ENTRY_CANCEL') {
        if (rec.targetId) exitedIds.add(rec.targetId);
        if (rec.targetClientEventId) exitedCids.add(rec.targetClientEventId);
        continue;
      }
      if (rec.type !== 'VISITOR_ENTRY_CREATE' && rec.type !== 'PASS_ADMIT') continue;
      const s = await openSecret(core, rec);
      if (!s) continue;
      const p = s.payload;
      const unitId = Array.isArray(p.unitIds) ? (p.unitIds[0] as number | undefined) : undefined;
      local.push({
        entryId: null,
        clientEventId: rec.clientEventId,
        visitorName: typeof p.name === 'string' ? p.name : '',
        unitLabel: unitId ? (units.get(unitId) ?? null) : null,
        checkedInAt: rec.deviceRecordedAt,
      });
    }
    return [
      ...local.filter(l => !exitedCids.has(l.clientEventId!)),
      ...server.filter(s => !s.entryId || !exitedIds.has(s.entryId)),
    ];
  }

  const reader: EngineCacheReader = {
    units: () => read<BootstrapUnit>('units'),
    gates: () => read<{ id: number; name: string }>('gates'),
    passes: () => read<CachedPass>('passes'),
    revokedPassIds: async () => (await read<RevokedPass>('revoked')).map(r => r.passId),
    revokedPasses: () => read<RevokedPass>('revoked'),
    blacklist: () => read<BootstrapBlacklistItem>('blacklist'),
    insideNow,
    async guards() {
      const row = await core.db.get('drafts', GUARD_TILES);
      const key = await core.keyIfAny();
      if (!row || !key) return [];
      try {
        return await openRecord<GuardTile[]>(key, 'drafts', GUARD_TILES, row.sealed);
      } catch {
        return [];
      }
    },
    config: async () => ((await getMeta(core.db, 'lastConfig')) as ConsoleConfig | undefined) ?? null,
    settings: async () => (await read<GateVisitorSettings>('settings'))[0] ?? null,
    device: facts,
    async markPassUsed(passId, localDate) {
      const passes = await read<CachedPass>('passes');
      await write({
        passes: passes.map(p =>
          p.id === passId
            ? { ...p, entriesUsedLocal: p.entriesUsedLocal + 1, lastUsedDateLocal: localDate }
            : p,
        ),
      });
    },
    vehicles: () => read<VehicleCacheItem>('vehicles'),
    staffCards: async () => (await staffRows()).map(r => ({ ...r.card, stale: r.stale })),
    async rememberStaffCard(card) {
      const k = staffKey(card);
      const rows = (await staffRows()).filter(r => staffKey(r.card) !== k);
      rows.unshift({ card, usedAt: core.now(), stale: false });
      rows.sort((a, b) => b.usedAt - a.usedAt);
      await write({ staff: rows.slice(0, STAFF_MAX) });
    },
    async markStaffStale(personType, personId) {
      const k = staffKey({ personType, personId });
      const rows = await staffRows();
      if (!rows.some(r => staffKey(r.card) === k)) return;
      await write({ staff: rows.map(r => (staffKey(r.card) === k ? { ...r, stale: true } : r)) });
    },
    async saveGuardTiles(tiles) {
      const key = await core.key();
      const sealed = await sealRecord(key, 'drafts', GUARD_TILES, tiles);
      await core.db.put('drafts', { screen: GUARD_TILES, updatedAt: core.wall(), sealed });
    },
  };

  return {
    reader,
    read,
    bootstrap,
    refreshVehicles,
    forget: () => mem.clear(),
    needsFull: () => corrupt,
  };
}
