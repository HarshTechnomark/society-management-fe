/**
 * What every engine part shares (the database, the key, corrected time, the network, the mutex) and the outbox
 * store operations (spec 27 BR-27-21 to BR-27-23, section 7.3). Every write of an outbox row goes through `lock`, so a
 * read-decrypt-seal-write cycle never races another one in this tab; the insert also re-checks `meta.seqCounter`
 * inside its transaction (another tab).
 */
import type { ConsoleConfig, OutboxItemType } from '@/types/gate';
import { CONSOLE_DEFAULTS } from '@/types/gate';
import type { ClockService } from '../clock';
import type { ConnectivityService } from '../connectivity';
import { openRecord, sealRecord } from '../crypto';
import {
  getMeta,
  setMeta,
  type GateStore,
  type Lane,
  type OutboxRecord,
  type OutboxSecret,
  type OutboxStatus,
} from '../db';
import type { EngineEventName, EngineEvents, OutboxView } from '../engine.types';
import { LocalStorageFullError } from '../errors';
import type { EngineEnv } from './env';
import type { EngineNet } from './net';
import { ACTIVE, QUEUED } from './pure';

export interface Limits {
  outboxEvents: number;
  mediaFiles: number;
  mediaBytes: number;
  batchEvents: number;
  offlineMaxHours: number;
}

export interface Core {
  db: GateStore;
  clock: ClockService;
  conn: ConnectivityService;
  net: EngineNet;
  env: EngineEnv;
  appVersion: string;
  /** Device wall time (ms). */
  wall(): number;
  /** Corrected time (BR-27-43). */
  now(): number;
  random(): number;
  /** `sa_gate_key`, created when missing (BR-27-13). */
  key(): Promise<CryptoKey>;
  keyIfAny(): Promise<CryptoKey | null>;
  forgetKey(): void;
  lock<T>(fn: () => Promise<T>): Promise<T>;
  /** Schedules a state recompute. */
  changed(): void;
  emit<E extends EngineEventName>(event: E, data: EngineEvents[E]): void;
  limits(): Limits;
  config(): ConsoleConfig | null;
  /** Society and guard of the session (owner of an uploaded file), or null when nobody is signed in. */
  uploader(): { societyId: number; userId: number } | null;
}

/** A FIFO mutex: `lock(fn)` runs after every earlier `fn` settled. Not re-entrant. */
export function mutex() {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(fn: () => Promise<T>): Promise<T> => {
    const run = tail.then(fn, fn);
    tail = run.catch(() => undefined);
    return run;
  };
}

export function limitsOf(config: ConsoleConfig | null): Limits {
  const l = config?.limits;
  return {
    outboxEvents: l?.outboxEvents ?? CONSOLE_DEFAULTS.outboxEvents,
    mediaFiles: l?.mediaFiles ?? CONSOLE_DEFAULTS.mediaFiles,
    mediaBytes: (l?.mediaMegabytes ?? CONSOLE_DEFAULTS.mediaMegabytes) * 1024 * 1024,
    batchEvents: Math.min(50, l?.batchEvents ?? CONSOLE_DEFAULTS.batchEvents),
    offlineMaxHours: config?.settings?.offlineMaxHours ?? CONSOLE_DEFAULTS.offlineMaxHours,
  };
}

// ------------------------------------------------------------------ outbox rows

/** The decrypted secret, or null when the row was tampered with (T27-32) or the key is gone. */
export async function openSecret(core: Core, rec: OutboxRecord): Promise<OutboxSecret | null> {
  const key = await core.keyIfAny();
  if (!key) return null;
  try {
    return await openRecord<OutboxSecret>(key, 'outbox', rec.seq, rec.sealed);
  } catch {
    return null;
  }
}

export const allItems = (core: Core) => core.db.getAll('outbox');

export async function itemsWith(core: Core, statuses: readonly OutboxStatus[]): Promise<OutboxRecord[]> {
  const lists = await Promise.all(statuses.map(s => core.db.getAll('outbox', { index: 'status', only: s })));
  return lists.flat().sort((a, b) => a.seq - b.seq);
}

export async function itemByCid(core: Core, clientEventId: string): Promise<OutboxRecord | null> {
  const rows = await core.db.getAll('outbox', { index: 'clientEventId', only: clientEventId });
  return rows[0] ?? null;
}

export interface InsertInput {
  clientEventId: string;
  type: OutboxItemType;
  lane: Lane;
  priority: boolean;
  deviceRecordedAt: string;
  recordedByUserId: number | null;
  targetClientEventId: string | null;
  targetId: number | null;
  photoLocalId: string | null;
  /** Extra photos owned by the item (incident evidence, 27.6). */
  morePhotoLocalIds?: string[];
  timeSuspect: boolean;
  secret: OutboxSecret;
  resultCode?: string | null;
  /** SOS (and internal follow-ups) are stored over the quota (BR-27-32). */
  ignoreQuota?: boolean;
  /** The first status from the number of queued items already in the outbox (direct-send decision, BR-27-24). */
  decide: (queuedBefore: number) => OutboxStatus;
}

/**
 * BR-27-21 / 23: one completed transaction with the row and `meta.seqCounter + 1`. The secret is sealed for
 * `outbox:<seq>` before the transaction (no WebCrypto inside it), so the counter read before sealing is checked
 * again inside; another tab moving it makes us seal again. Throws `LocalStorageFullError` over the quota and the
 * store's error when the write itself fails.
 */
export async function insertItem(core: Core, input: InsertInput): Promise<OutboxRecord> {
  const key = await core.key();
  const limit = core.limits().outboxEvents;
  return core.lock(async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const counter = (await getMeta(core.db, 'seqCounter')) ?? 0;
      const seq = counter + 1;
      const sealed = await sealRecord(key, 'outbox', seq, input.secret);
      const at = core.wall();
      const rec = await core.db.write(['meta', 'outbox', 'media'], async tx => {
        if (((await getMeta(tx, 'seqCounter')) ?? 0) !== counter) return null;
        if (!input.ignoreQuota) {
          let active = 0;
          for (const s of ACTIVE) active += await tx.count('outbox', { index: 'status', only: s });
          if (active >= limit) throw new LocalStorageFullError();
        }
        let queued = 0;
        for (const s of QUEUED) queued += await tx.count('outbox', { index: 'status', only: s });
        const row: OutboxRecord = {
          seq,
          clientEventId: input.clientEventId,
          lane: input.lane,
          type: input.type,
          status: input.decide(queued),
          priority: input.priority,
          attempts: 0,
          nextAttemptAt: 0,
          deviceRecordedAt: input.deviceRecordedAt,
          recordedByUserId: input.recordedByUserId,
          targetClientEventId: input.targetClientEventId,
          targetId: input.targetId,
          batchId: null,
          resultEntityId: null,
          resultCode: input.resultCode ?? null,
          timeSuspect: input.timeSuspect,
          photoLocalId: input.photoLocalId,
          createdAt: at,
          updatedAt: at,
          sealed,
        };
        await setMeta(tx, 'seqCounter', seq);
        await tx.add('outbox', row);
        if (input.photoLocalId) {
          const m = await tx.get('media', input.photoLocalId);
          if (m) await tx.put('media', { ...m, ownerClientEventId: input.clientEventId });
        }
        for (const id of input.morePhotoLocalIds ?? []) {
          const m = await tx.get('media', id);
          if (m) await tx.put('media', { ...m, ownerClientEventId: input.clientEventId });
        }
        return row;
      });
      if (rec) {
        core.changed();
        return rec;
      }
    }
    throw new Error('Could not reserve an outbox number');
  });
}

export interface UpdateOptions {
  /** Only update when this holds for the current row (status checks). */
  when?: (rec: OutboxRecord) => boolean;
  /** Changes the encrypted part (payload, route, error detail). */
  secret?: (s: OutboxSecret, rec: OutboxRecord) => OutboxSecret;
}

/**
 * Updates one row under the mutex: re-reads it, applies `patch` (an object or a function of the row), re-seals the
 * secret when asked. Returns the new row, or null when it is gone or `when` said no.
 */
export async function updateItem(
  core: Core,
  seq: number,
  patch: Partial<OutboxRecord> | ((rec: OutboxRecord) => Partial<OutboxRecord>),
  opts: UpdateOptions = {},
): Promise<OutboxRecord | null> {
  return core.lock(async () => {
    const cur = await core.db.get('outbox', seq);
    if (!cur || (opts.when && !opts.when(cur))) return null;
    const p = typeof patch === 'function' ? patch(cur) : patch;
    let next: OutboxRecord = { ...cur, ...p, seq: cur.seq, updatedAt: core.wall() };
    if (opts.secret) {
      const s = await openSecret(core, cur);
      if (s) {
        const key = await core.key();
        next = { ...next, sealed: await sealRecord(key, 'outbox', seq, opts.secret(s, next)) };
      }
    }
    await core.db.put('outbox', next);
    core.changed();
    return next;
  });
}

export async function deleteItems(core: Core, seqs: number[]): Promise<void> {
  if (!seqs.length) return;
  await core.lock(() =>
    core.db.write(['outbox'], async tx => {
      for (const s of seqs) await tx.delete('outbox', s);
    }),
  );
  core.changed();
}

export async function toView(core: Core, rec: OutboxRecord): Promise<OutboxView> {
  const s = await openSecret(core, rec);
  return {
    seq: rec.seq,
    clientEventId: rec.clientEventId,
    type: rec.type,
    lane: rec.lane,
    status: rec.status,
    attempts: rec.attempts,
    deviceRecordedAt: rec.deviceRecordedAt,
    recordedByUserId: rec.recordedByUserId,
    resultCode: rec.resultCode,
    resultEntityId: rec.resultEntityId,
    timeSuspect: rec.timeSuspect,
    targetId: rec.targetId,
    targetClientEventId: rec.targetClientEventId,
    payload: s?.payload ?? {},
    requestId: s?.errorDetail?.requestId,
    errorDetail: s?.errorDetail,
  };
}
