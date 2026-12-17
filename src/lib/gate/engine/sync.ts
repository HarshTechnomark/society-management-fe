/**
 * The sync loop (spec 27 BR-27-23 to BR-27-31, BR-27-54, 5.9, 6.1): resend stored batches first (same
 * `clientBatchId`), then the priority lane, then the queue strictly by `seq`: lane A events in batches of ≤ 50 events /
 * 256 KB, lane B items one by one. Media are uploaded before the event that uses them. Results settle the items,
 * rewrite dependants to the created `entityId` or reject them with `TARGET_REJECTED`, and run the 5.9 handlers.
 */
import { ApiError } from '@/lib/apiClient';
import { OUTBOX_ROUTES, type OutboxItemType, type OutboxPayload } from '@/types/gate';
import { classifyError, HOLD_MS, retryDelayMs } from '../api';
import type { BlockReason } from '../connectivity';
import { uuid } from '../crypto';
import { setMeta, type OutboxRecord, type OutboxSecret, type OutboxStatus } from '../db';
import type { RecordOptions } from '../engine.types';
import { AGE_EXPIRE_MS } from '../state';
import { allItems, deleteItems, itemsWith, openSecret, updateItem, type Core } from './core';
import { uploadMedia, withFileId } from './media';
import {
  BATCH_IN_PROGRESS_WAIT_MS,
  batchEventOf,
  CLIENT_CODE,
  conflictOf,
  cutBatch,
  decisionOutcome,
  DRAFT_MEDIA_MS,
  entityIdOf,
  envelopeOf,
  isDecisionRace,
  isDoneConflict,
  jsonBytes,
  KEEP_DISCARDED_MS,
  KEEP_SETTLED_MS,
  LATE_ATTACH_MS,
  QUARANTINE_MS,
  routeFor,
  scrubPayload,
  SETTLED,
  staffAlreadyInside,
  uploadRefused,
} from './pure';

export interface SyncMemory {
  /** BR-27-28 engine-wide backoff after a retryable failure. */
  backoff: { attempt: number; until: number };
  /** Seqs to send one per batch after a `400` (BR-27-26). */
  split: Set<number>;
  lastSyncAt: number | null;
}

export const newSyncMemory = (): SyncMemory => ({
  backoff: { attempt: 0, until: 0 },
  split: new Set(),
  lastSyncAt: null,
});

export interface SyncHost {
  core: Core;
  mem: SyncMemory;
  canSend(): boolean;
  /** BR-27-29 pause class: revoke, not paired, session lost, plan. */
  pause(reason: BlockReason, code: string): Promise<void>;
  /** Arms the backoff timer for wall time `at`. */
  wakeAt(at: number): void;
  /** Records a follow-up event (5.9 check-in), same path as `recordEvent` but queued. */
  follow<T extends OutboxItemType>(
    type: T,
    payload: OutboxPayload<T>,
    opts: RecordOptions & { deviceRecordedAt?: string },
  ): Promise<unknown>;
}

type Outcome = 'continue' | 'stop';
export interface SendResult {
  outcome: Outcome;
  rec: OutboxRecord | null;
  data?: unknown;
  error?: ApiError;
}

const asApiError = (e: unknown) =>
  e instanceof ApiError ? e : new ApiError(0, 'NETWORK_ERROR', e instanceof Error ? e.message : 'failed');

// ------------------------------------------------------------------ settling

interface SettleInfo {
  code?: string | null;
  entityId?: number | null;
  requestId?: string;
  fields?: string[];
  /** Keep `batchId` (default clears it once final). */
}

/** Moves an item to a final (or failure-queue) status and runs what follows (dependants, media, events). */
export async function settle(
  host: SyncHost,
  seq: number,
  status: OutboxStatus,
  info: SettleInfo = {},
): Promise<OutboxRecord | null> {
  const { core } = host;
  const done = status === 'APPLIED' || status === 'CONFLICT' || status === 'SUPERSEDED';
  const rec = await updateItem(
    core,
    seq,
    cur => ({
      status,
      resultCode: info.code ?? null,
      resultEntityId: info.entityId ?? cur.resultEntityId,
      nextAttemptAt: 0,
    }),
    {
      secret: s => {
        const detail =
          info.requestId || info.fields?.length
            ? { ...s.errorDetail, requestId: info.requestId, fields: info.fields }
            : s.errorDetail;
        return { ...s, payload: done ? scrubPayload(s.payload) : s.payload, errorDetail: detail };
      },
    },
  );
  if (!rec) return null;
  if (SETTLED.includes(status))
    core.emit('itemSettled', {
      clientEventId: rec.clientEventId,
      type: rec.type,
      status,
      code: rec.resultCode,
    });
  if (done && rec.resultEntityId) await rewriteDependants(host, rec.clientEventId, rec.resultEntityId);
  if ((status === 'APPLIED' || status === 'CONFLICT') && rec.photoLocalId) {
    const m = await core.db.get('media', rec.photoLocalId);
    if (m && m.status === 'LINKED') await core.db.delete('media', m.id);
  }
  if ((status === 'APPLIED' || status === 'CONFLICT') && rec.type === 'INCIDENT_CREATE') {
    const owned = await core.db.getAll('media', { index: 'ownerClientEventId', only: rec.clientEventId });
    for (const m of owned)
      if (m.status === 'LINKED' || m.status === 'DROPPED') await core.db.delete('media', m.id);
  }
  if (status === 'REJECTED' || status === 'EXPIRED' || status === 'DISCARDED')
    await cascadeRejected(host, rec.clientEventId);
  return rec;
}

/** BR-27-23: pending dependants act on the created record's server id from now on. */
async function rewriteDependants(host: SyncHost, clientEventId: string, entityId: number) {
  const deps = (await allItems(host.core)).filter(
    r =>
      r.targetClientEventId === clientEventId &&
      r.targetId == null &&
      r.batchId == null &&
      (r.status === 'PENDING' || r.status === 'HELD'),
  );
  for (const d of deps)
    await updateItem(
      host.core,
      d.seq,
      { targetId: entityId },
      {
        when: r => r.targetId == null && r.batchId == null,
        secret: s => ({ ...s, route: routeFor(d.type, entityId) ?? s.route }),
      },
    );
}

/** BR-27-23: the dependants of a rejected create go to the failure queue with `TARGET_REJECTED`. */
async function cascadeRejected(host: SyncHost, clientEventId: string) {
  const deps = (await allItems(host.core)).filter(
    r => r.targetClientEventId === clientEventId && (r.status === 'PENDING' || r.status === 'HELD'),
  );
  for (const d of deps) {
    if (d.batchId) await dropBatch(host, d.batchId);
    await settle(host, d.seq, 'REJECTED', { code: CLIENT_CODE.targetRejected });
  }
}

/** A stored batch whose members changed can never be re-sent as it was: forget it, its items are cut again. */
export async function dropBatch(host: SyncHost, clientBatchId: string) {
  const { core } = host;
  await core.db.delete('batches', clientBatchId);
  const members = (await allItems(core)).filter(r => r.batchId === clientBatchId);
  for (const m of members)
    await updateItem(core, m.seq, { batchId: null }, { when: r => r.batchId === clientBatchId });
}

/** REJECTED with the 5.9 handlers first. */
async function reject(
  host: SyncHost,
  rec: OutboxRecord,
  e: { code: string; requestId?: string; fields?: string[] },
) {
  const { core } = host;
  const info = { code: e.code, requestId: e.requestId, fields: e.fields };
  if (e.code === CLIENT_CODE.tooOld) return settle(host, rec.seq, 'EXPIRED', info);
  if (isDoneConflict(e.code)) return settle(host, rec.seq, 'CONFLICT', info);
  const s = await openSecret(core, rec);
  if (s && rec.type === 'STAFF_ENTRY' && e.code === 'ALREADY_INSIDE' && core.net.staffInside) {
    try {
      if (staffAlreadyInside(await core.net.staffInside(), s.payload, rec.deviceRecordedAt))
        return settle(host, rec.seq, 'SUPERSEDED', { ...info, code: CLIENT_CODE.staffAlreadyInside });
    } catch {
      /* keep the plain rejection */
    }
  }
  if (s && rec.targetId && isDecisionRace(rec.type, e.code, s.payload)) {
    try {
      const entry = await core.net.entry(rec.targetId);
      const out = decisionOutcome(entry);
      if (out.kind === 'SUPERSEDED') {
        const r = await settle(host, rec.seq, 'SUPERSEDED', { code: CLIENT_CODE.residentApproved });
        if (out.checkIn) {
          const already = (await allItems(core)).some(
            x =>
              x.type === 'VISITOR_ENTRY_CHECK_IN' &&
              x.targetId === rec.targetId &&
              !['REJECTED', 'DISCARDED', 'EXPIRED'].includes(x.status),
          );
          if (!already)
            await host.follow(
              'VISITOR_ENTRY_CHECK_IN',
              {},
              {
                targetId: rec.targetId,
                deviceRecordedAt: rec.deviceRecordedAt,
                recordedByUserId: rec.recordedByUserId ?? undefined,
                direct: false,
              },
            );
        }
        return r;
      }
      if (out.kind === 'DENIED')
        return settle(host, rec.seq, 'REJECTED', { ...info, code: CLIENT_CODE.enteredAfterDenied });
    } catch {
      /* keep the plain rejection */
    }
  }
  return settle(host, rec.seq, 'REJECTED', info);
}

// ------------------------------------------------------------------ failures

function backoff(host: SyncHost, retryAfter?: number): number {
  const { mem, core } = host;
  mem.backoff.attempt += 1;
  const delay = retryDelayMs(mem.backoff.attempt, retryAfter, () => core.random());
  mem.backoff.until = core.wall() + delay;
  host.wakeAt(mem.backoff.until);
  return mem.backoff.until;
}

function waitShort(host: SyncHost, ms: number): number {
  const until = host.core.wall() + ms;
  host.mem.backoff.until = Math.max(host.mem.backoff.until, until);
  host.wakeAt(host.mem.backoff.until);
  return until;
}

export function resetBackoff(host: SyncHost) {
  host.mem.backoff = { attempt: 0, until: 0 };
}

/** A send reached the server: "Last sync" is kept in `meta` so a reload still shows it (browser test B1). */
export function markSynced(host: SyncHost) {
  const at = host.core.wall();
  host.mem.lastSyncAt = at;
  void host.core.db.write(['meta'], tx => setMeta(tx, 'lastSyncAt', at)).catch(() => undefined);
}

/** BR-27-28 / 29 for one item sent to its own route. */
async function itemFailed(host: SyncHost, rec: OutboxRecord, err: unknown): Promise<SendResult> {
  const e = asApiError(err);
  const { core } = host;
  if (rec.type === 'SHIFT_END' && e.status === 404 && e.code === 'SHIFT_NOT_FOUND')
    return { outcome: 'continue', rec: await settle(host, rec.seq, 'APPLIED') }; // already ended (27.1 README 6)
  const c = classifyError(e.status, e.code, 'item');
  const fail = (patch: Partial<OutboxRecord>) =>
    updateItem(core, rec.seq, cur => ({ attempts: cur.attempts + 1, ...patch }));
  switch (c.cls) {
    case 'RETRY': {
      const until = backoff(host, e.retryAfterSeconds);
      return { outcome: 'stop', rec: await fail({ status: 'PENDING', nextAttemptAt: until }), error: e };
    }
    case 'RETRY_SOON': {
      const until = waitShort(host, c.waitMs ?? 1_000);
      return { outcome: 'stop', rec: await fail({ status: 'PENDING', nextAttemptAt: until }), error: e };
    }
    case 'PAUSE': {
      const r = await fail({ status: 'HELD', nextAttemptAt: 0, resultCode: e.code });
      await host.pause(c.pause!, e.code);
      return { outcome: 'stop', rec: r, error: e };
    }
    case 'HOLD': {
      const r = await fail({
        status: 'HELD',
        nextAttemptAt: core.wall() + (c.waitMs ?? HOLD_MS),
        resultCode: e.code,
      });
      host.wakeAt(core.wall() + (c.waitMs ?? HOLD_MS));
      return { outcome: 'continue', rec: r, error: e };
    }
    default: {
      const cur = (await core.db.get('outbox', rec.seq)) ?? rec;
      await updateItem(core, rec.seq, { attempts: cur.attempts + 1 });
      const r = await reject(
        host,
        { ...cur, attempts: cur.attempts + 1 },
        {
          code: e.code,
          requestId: e.requestId,
          fields: e.errors?.map(x => x.field),
        },
      );
      return { outcome: 'continue', rec: r, error: e };
    }
  }
}

// ------------------------------------------------------------------ media first (BR-27-54)

type MediaStep = { ok: true; secret: OutboxSecret; photoRefused?: boolean } | { ok: false; error: unknown };

async function ensureMedia(host: SyncHost, rec: OutboxRecord, secret: OutboxSecret): Promise<MediaStep> {
  const main = await ensureMainMedia(host, rec, secret);
  if (!main.ok || rec.type !== 'INCIDENT_CREATE') return main;
  return ensureMoreMedia(host, rec, main);
}

/**
 * 27.6: the other evidence photos of an incident (`morePhotoLocalIds`, owned by the item): each is uploaded and its
 * file id added to `fileIds` before the item is sent. A refused photo is dropped (the incident goes without it).
 */
async function ensureMoreMedia(
  host: SyncHost,
  rec: OutboxRecord,
  step: Extract<MediaStep, { ok: true }>,
): Promise<MediaStep> {
  const { core } = host;
  const rows = (
    await core.db.getAll('media', { index: 'ownerClientEventId', only: rec.clientEventId })
  ).filter(m => m.id !== rec.photoLocalId && m.status !== 'DROPPED' && m.status !== 'LINKED');
  let secret = step.secret;
  for (const row of rows) {
    try {
      const fileId = await uploadMedia(core, row.id);
      const next = await updateItem(
        core,
        rec.seq,
        {},
        { secret: s => ({ ...s, payload: withFileId(s.payload, rec.type, fileId) }) },
      );
      const cur = await core.db.get('media', row.id);
      if (cur) await core.db.put('media', { ...cur, status: 'LINKED', fileId });
      const s = next ? await openSecret(core, next) : null;
      secret = s ?? { ...secret, payload: withFileId(secret.payload, rec.type, fileId) };
    } catch (err) {
      const e = asApiError(err);
      if (!uploadRefused(e.status, e.code)) return { ok: false, error: e };
      const cur = await core.db.get('media', row.id);
      if (cur) await core.db.put('media', { ...cur, status: 'DROPPED' });
    }
  }
  return { ...step, secret };
}

async function ensureMainMedia(host: SyncHost, rec: OutboxRecord, secret: OutboxSecret): Promise<MediaStep> {
  const { core } = host;
  if (!rec.photoLocalId) return { ok: true, secret };
  const row = await core.db.get('media', rec.photoLocalId);
  if (!row || row.status === 'DROPPED') {
    await updateItem(core, rec.seq, { photoLocalId: null });
    return { ok: true, secret };
  }
  if (row.status === 'LINKED') return { ok: true, secret };
  try {
    const fileId = await uploadMedia(core, row.id);
    // the file id goes into the payload ONCE, durably, before the event is sent (a retry resends the same body)
    const next = await updateItem(
      core,
      rec.seq,
      {},
      { secret: s => ({ ...s, payload: withFileId(s.payload, rec.type, fileId) }) },
    );
    const cur = await core.db.get('media', row.id);
    if (cur) await core.db.put('media', { ...cur, status: 'LINKED', fileId });
    const s = next ? await openSecret(core, next) : null;
    return { ok: true, secret: s ?? { ...secret, payload: withFileId(secret.payload, rec.type, fileId) } };
  } catch (err) {
    const e = asApiError(err);
    // retryable (network, 5xx, 408, 429, session): the item and its photo stay queued and retry with backoff
    if (!uploadRefused(e.status, e.code)) return { ok: false, error: e };
    // refused for good: send without the photo. The photo row stays with its owner: a walk-in attaches it once
    // APPLIED (late attach), a REJECTED item keeps it for "Edit and resubmit" (never deleted before APPLIED).
    await updateItem(core, rec.seq, { photoLocalId: null });
    return { ok: true, secret, photoRefused: true };
  }
}

// ------------------------------------------------------------------ one item to its route

/**
 * Sends one item to its online route (direct send, priority lane, lane B). The item may be PENDING (it becomes
 * SENDING here) or already SENDING (inserted for a direct send).
 */
export async function sendItem(
  host: SyncHost,
  seq: number,
  opts: { background: boolean },
): Promise<SendResult> {
  const { core } = host;
  let rec = await core.db.get('outbox', seq);
  if (!rec) return { outcome: 'continue', rec: null };
  if (rec.status === 'PENDING')
    rec =
      (await updateItem(core, seq, { status: 'SENDING' }, { when: r => r.status === 'PENDING' })) ??
      undefined;
  if (!rec || rec.status !== 'SENDING') return { outcome: 'continue', rec: rec ?? null };
  let secret = await openSecret(core, rec);
  if (!secret)
    return { outcome: 'continue', rec: await settle(host, seq, 'REJECTED', { code: CLIENT_CODE.corrupt }) };

  const media = await ensureMedia(host, rec, secret);
  if (!media.ok) return itemFailed(host, rec, media.error);
  secret = media.secret;
  rec = (await core.db.get('outbox', seq)) ?? rec;
  if (media.photoRefused && rec.lane === 'A' && !rec.priority) {
    // the online route still asks for the photo (BR-17-24); the batch route takes the event without it (27.1 D19)
    return { outcome: 'continue', rec: await updateItem(core, seq, { status: 'PENDING', nextAttemptAt: 0 }) };
  }

  const route = secret.route.includes(':id') ? routeFor(rec.type, rec.targetId) : secret.route;
  if (!route) {
    // the target is not created yet: wait for it
    return { outcome: 'continue', rec: await updateItem(core, seq, { status: 'PENDING' }) };
  }
  const key = rec.lane === 'B' || OUTBOX_ROUTES[rec.type].idempotent ? rec.clientEventId : undefined;
  try {
    const data = await core.net.route(route, secret.payload, key, opts.background);
    await updateItem(core, seq, cur => ({ attempts: cur.attempts + 1 }));
    resetBackoff(host);
    markSynced(host);
    const conflict = conflictOf(rec.type, data);
    const r = await settle(host, seq, conflict ? 'CONFLICT' : 'APPLIED', {
      code: conflict,
      entityId: entityIdOf(rec.type, data) ?? rec.targetId,
    });
    return { outcome: 'continue', rec: r, data };
  } catch (err) {
    return itemFailed(host, rec, err);
  }
}

// ------------------------------------------------------------------ batches

async function batchFailed(
  host: SyncHost,
  seqs: number[],
  clientBatchId: string,
  err: unknown,
): Promise<Outcome> {
  const e = asApiError(err);
  const { core, mem } = host;
  const c = classifyError(e.status, e.code, 'batch');
  const all = async (patch: Partial<OutboxRecord>) => {
    for (const s of seqs) await updateItem(core, s, cur => ({ attempts: cur.attempts + 1, ...patch }));
  };
  switch (c.cls) {
    case 'RETRY':
      await all({ status: 'PENDING', nextAttemptAt: backoff(host, e.retryAfterSeconds) });
      return 'stop';
    case 'RETRY_SOON':
      await all({
        status: 'PENDING',
        nextAttemptAt: waitShort(host, Math.max(c.waitMs ?? 0, BATCH_IN_PROGRESS_WAIT_MS)),
      });
      return 'stop';
    case 'PAUSE':
      await all({ status: 'HELD', nextAttemptAt: 0, resultCode: e.code });
      await host.pause(c.pause!, e.code);
      return 'stop';
    case 'HOLD':
      await all({ status: 'HELD', nextAttemptAt: core.wall() + (c.waitMs ?? HOLD_MS), resultCode: e.code });
      host.wakeAt(core.wall() + (c.waitMs ?? HOLD_MS));
      return 'stop';
    default:
      await core.db.delete('batches', clientBatchId);
      if (e.status === 400 && e.code === 'VALIDATION_FAILED' && seqs.length > 1) {
        // BR-27-26: split into single-event batches to find the bad item
        seqs.forEach(s => mem.split.add(s));
        for (const s of seqs) await updateItem(core, s, { status: 'PENDING', batchId: null });
        return 'continue';
      }
      for (const s of seqs) {
        const rec = await updateItem(core, s, cur => ({ attempts: cur.attempts + 1, batchId: null }));
        if (rec)
          await reject(host, rec, {
            code: e.code,
            requestId: e.requestId,
            fields: e.errors?.map(x => x.field),
          });
      }
      return 'continue';
  }
}

/** Sends (or re-sends) one batch of lane A items; `clientBatchId` given = a stored batch (BR-27-26 reuse). */
async function runBatch(host: SyncHost, members: OutboxRecord[], storedId?: string): Promise<Outcome> {
  const { core, mem } = host;
  const secrets: OutboxSecret[] = [];
  const recs: OutboxRecord[] = [];
  for (const rec of members) {
    const s = await openSecret(core, rec);
    if (!s) {
      if (storedId) await dropBatch(host, storedId);
      await settle(host, rec.seq, 'REJECTED', { code: CLIENT_CODE.corrupt });
      return 'continue';
    }
    secrets.push(s);
    recs.push(rec);
  }
  const clientBatchId = storedId ?? uuid();
  const seqs = recs.map(r => r.seq);
  if (storedId) {
    const b = await core.db.get('batches', storedId);
    if (b) await core.db.put('batches', { ...b, attempts: b.attempts + 1 });
  } else {
    // stored with its events BEFORE it is sent (BR-27-26)
    await core.db.put('batches', {
      clientBatchId,
      eventSeqs: seqs,
      status: 'SENT',
      attempts: 1,
      sentAt: core.wall(),
    });
  }
  for (const s of seqs)
    await updateItem(
      core,
      s,
      { status: 'SENDING', batchId: clientBatchId },
      { when: r => r.status === 'PENDING' },
    );

  const events = recs.map((r, i) => batchEventOf(r, secrets[i].payload));
  const envelope = envelopeOf(clientBatchId, events, {
    appVersion: core.appVersion,
    nowMs: core.now(),
    offsetMs: core.clock.offsetMs,
  });
  let res;
  try {
    res = await core.net.batch(envelope);
  } catch (err) {
    return batchFailed(host, seqs, clientBatchId, err);
  }
  resetBackoff(host);
  markSynced(host);
  const byCid = new Map(res.results.map(r => [r.clientEventId, r]));
  for (const rec of recs) {
    const r = byCid.get(rec.clientEventId);
    if (!r) {
      await updateItem(core, rec.seq, { status: 'PENDING', batchId: null });
      continue;
    }
    if (r.status === 'APPLIED' || r.status === 'DUPLICATE')
      await settle(host, rec.seq, 'APPLIED', { entityId: r.entityId });
    else if (r.status === 'CONFLICT')
      await settle(host, rec.seq, 'CONFLICT', { code: r.code, entityId: r.entityId });
    else {
      const cur = (await core.db.get('outbox', rec.seq)) ?? rec;
      await reject(host, cur, { code: r.code ?? 'REJECTED' });
    }
    mem.split.delete(rec.seq);
  }
  const b = await core.db.get('batches', clientBatchId);
  if (b) await core.db.put('batches', { ...b, status: 'CONFIRMED', confirmedAt: core.wall() });
  return 'continue';
}

// ------------------------------------------------------------------ housekeeping

/** BR-27-30: PENDING / HELD items 72 hours old become EXPIRED without being sent. */
export async function expireOld(host: SyncHost) {
  const { core } = host;
  const now = core.now();
  for (const rec of await itemsWith(core, ['PENDING', 'HELD'])) {
    if (now - Date.parse(rec.deviceRecordedAt) < AGE_EXPIRE_MS) continue;
    if (rec.batchId) await dropBatch(host, rec.batchId);
    await settle(host, rec.seq, 'EXPIRED', { code: CLIENT_CODE.tooOld });
  }
}

/** HELD by a 5-minute hold (suspended society) whose time came → PENDING. */
async function releaseHolds(host: SyncHost) {
  const wall = host.core.wall();
  for (const rec of await itemsWith(host.core, ['HELD']))
    if (rec.nextAttemptAt > 0 && rec.nextAttemptAt <= wall)
      await updateItem(host.core, rec.seq, { status: 'PENDING' }, { when: r => r.status === 'HELD' });
}

/** Pause cleared (signed in again, re-paired, plan back): every paused HELD item → PENDING. */
export async function releasePaused(host: SyncHost) {
  for (const rec of await itemsWith(host.core, ['HELD']))
    if (rec.nextAttemptAt === 0)
      await updateItem(
        host.core,
        rec.seq,
        { status: 'PENDING', resultCode: null },
        { when: r => r.status === 'HELD' },
      );
}

/** Retention of 7.3: settled rows 24 h, discarded 7 days, confirmed batches 24 h, quarantine 7 days, orphan media. */
export async function cleanup(host: SyncHost) {
  const { core } = host;
  const wall = core.wall();
  const rows = await allItems(core);
  await deleteItems(
    core,
    rows
      .filter(
        r =>
          (['APPLIED', 'CONFLICT', 'SUPERSEDED'].includes(r.status) &&
            wall - r.updatedAt >= KEEP_SETTLED_MS) ||
          (r.status === 'DISCARDED' && wall - r.updatedAt >= KEEP_DISCARDED_MS),
      )
      .map(r => r.seq),
  );
  const cids = new Set(rows.map(r => r.clientEventId));
  await core.db.write(['batches', 'quarantine', 'keys', 'media'], async tx => {
    for (const b of await tx.getAll('batches', { index: 'status', only: 'CONFIRMED' }))
      if (wall - (b.confirmedAt ?? b.sentAt) >= KEEP_SETTLED_MS) await tx.delete('batches', b.clientBatchId);
    for (const q of await tx.getAll('quarantine'))
      if (wall - q.quarantinedAt >= QUARANTINE_MS) await tx.delete('quarantine', q.seq);
    const wrap = await tx.get('keys', 'quarantine_wrap');
    if (wrap?.expiresAt && wrap.expiresAt <= wall) await tx.delete('keys', 'quarantine_wrap');
    for (const m of await tx.getAll('media')) {
      const age = wall - m.createdAt;
      // a photo no item ever took (the form was left, a direct send failed) is gone after an hour; one whose item
      // is gone after the late-attach window
      const draft = !m.ownerClientEventId && age >= DRAFT_MEDIA_MS;
      const orphan = !!m.ownerClientEventId && !cids.has(m.ownerClientEventId) && age >= LATE_ATTACH_MS;
      if (m.status === 'DROPPED' || draft || orphan) await tx.delete('media', m.id);
    }
  });
}

/**
 * BR-27-54 late attach: a walk-in sent without its photo gets it through `POST /gate/visitors/entries/:id/photo`
 * once APPLIED. A photo whose item is still queued or REJECTED stays (retry, "Edit and resubmit"); a photo of an
 * applied non-walk-in, a superseded / expired / discarded item, or one the server refuses for good is removed.
 */
async function lateAttach(host: SyncHost) {
  const { core } = host;
  for (const m of await core.db.getAll('media')) {
    if (!m.ownerClientEventId || m.status === 'DROPPED' || m.status === 'LINKED') continue;
    const owner = (await core.db.getAll('outbox', { index: 'clientEventId', only: m.ownerClientEventId }))[0];
    if (!owner || owner.photoLocalId === m.id) continue;
    if (owner.status === 'REJECTED' || !(SETTLED.includes(owner.status) || owner.status === 'DISCARDED'))
      continue;
    const applied = owner.status === 'APPLIED' || owner.status === 'CONFLICT';
    if (
      owner.type !== 'VISITOR_ENTRY_CREATE' ||
      !applied ||
      !owner.resultEntityId ||
      core.wall() - owner.createdAt > LATE_ATTACH_MS
    ) {
      await core.db.delete('media', m.id);
      continue;
    }
    try {
      const fileId = await uploadMedia(core, m.id);
      await core.net.route(
        `/gate/visitors/entries/${owner.resultEntityId}/photo`,
        { photoFileId: fileId },
        undefined,
        true,
      );
      await core.db.delete('media', m.id);
    } catch (err) {
      const e = asApiError(err);
      // the entry is APPLIED: a photo refused for good is dropped, anything else is tried again on the next run
      if (!uploadRefused(e.status, e.code)) return;
      await core.db.delete('media', m.id);
    }
  }
}

// ------------------------------------------------------------------ the loop

/** Clears `batchId` on items whose stored batch is gone or confirmed (crash between steps). */
async function normaliseBatches(host: SyncHost) {
  const { core } = host;
  const sent = new Set(
    (await core.db.getAll('batches', { index: 'status', only: 'SENT' })).map(b => b.clientBatchId),
  );
  for (const r of await itemsWith(core, ['PENDING', 'HELD']))
    if (r.batchId && !sent.has(r.batchId)) await updateItem(core, r.seq, { batchId: null });
}

/**
 * True when the item must wait for its target (BR-27-23): the target is still queued and not earlier in the batch
 * being cut (`inRun`), or the item needs the server id in its route (lane B / direct). Settles impossible items.
 */
async function waiting(
  host: SyncHost,
  r: OutboxRecord,
  byCid: Map<string, OutboxRecord>,
  inRun: Set<number>,
): Promise<boolean> {
  if (!r.targetClientEventId || r.targetId != null) return false;
  const t = byCid.get(r.targetClientEventId);
  if (!t) {
    await settle(host, r.seq, 'REJECTED', { code: CLIENT_CODE.targetRejected });
    return true;
  }
  if (['REJECTED', 'EXPIRED', 'DISCARDED'].includes(t.status)) {
    await settle(host, r.seq, 'REJECTED', { code: CLIENT_CODE.targetRejected });
    return true;
  }
  if (['APPLIED', 'CONFLICT', 'SUPERSEDED'].includes(t.status)) {
    if (t.resultEntityId) {
      await rewriteDependants(host, t.clientEventId, t.resultEntityId);
      return r.lane === 'B';
    }
    return r.lane === 'B';
  }
  return r.lane === 'B' || !inRun.has(t.seq);
}

/** One sync run (inside the single flight). `force`: Sync now ignores the backoff once (BR-27-28). */
export async function syncRun(host: SyncHost, force: boolean): Promise<void> {
  const { core, mem } = host;
  await expireOld(host);
  await releaseHolds(host);
  await normaliseBatches(host);
  if (!host.canSend()) return;
  if (!force && mem.backoff.until > core.wall()) {
    host.wakeAt(mem.backoff.until);
    return;
  }
  const due = (r: OutboxRecord) => force || r.nextAttemptAt <= core.wall();
  const limit = core.limits().batchEvents;

  for (let guard = 0; guard < 10_000; guard++) {
    if (!host.canSend()) return;
    const all = await allItems(core);
    const byCid = new Map(all.map(r => [r.clientEventId, r]));
    const pending = all.filter(r => r.status === 'PENDING').sort((a, b) => a.seq - b.seq);
    if (!pending.length) break;

    // 1. stored batches first, unchanged (BR-27-26)
    const stored = (await core.db.getAll('batches', { index: 'status', only: 'SENT' })).sort(
      (a, b) => Math.min(...a.eventSeqs) - Math.min(...b.eventSeqs),
    );
    let outcome: Outcome | null = null;
    for (const b of stored) {
      const members = b.eventSeqs.map(s => all.find(r => r.seq === s));
      if (members.some(m => !m || m.status !== 'PENDING' || m.batchId !== b.clientBatchId)) {
        if (members.every(m => !m || m.batchId !== b.clientBatchId || m.status !== 'SENDING'))
          await dropBatch(host, b.clientBatchId);
        continue;
      }
      if (!due(members[0]!)) {
        host.wakeAt(members[0]!.nextAttemptAt);
        return;
      }
      outcome = await runBatch(host, members as OutboxRecord[], b.clientBatchId);
      break;
    }
    if (outcome) {
      if (outcome === 'stop') return;
      continue;
    }

    const free = pending.filter(r => !r.batchId);
    // 2. priority lane: SOS first (BR-27-24)
    let pr: OutboxRecord | null = null;
    for (const r of free)
      if (r.priority && due(r) && !(await waiting(host, r, byCid, new Set()))) {
        pr = r;
        break;
      }
    if (pr) {
      outcome = routeFor(pr.type, pr.targetId)
        ? (await sendItem(host, pr.seq, { background: true })).outcome
        : await runBatch(host, [pr]);
      if (outcome === 'stop') return;
      continue;
    }

    // 3. the queue by seq
    let head: OutboxRecord | null = null;
    const skip = new Set<number>();
    for (const r of free) {
      if (await waiting(host, r, byCid, new Set())) {
        skip.add(r.seq);
        continue;
      }
      if (!due(r)) {
        host.wakeAt(r.nextAttemptAt);
        return;
      }
      head = r;
      break;
    }
    if (!head) break;
    if (head.lane === 'B') {
      outcome = (await sendItem(host, head.seq, { background: true })).outcome;
      if (outcome === 'stop') return;
      continue;
    }

    // lane A: cut a batch (≤ limit events, ≤ 256 KB), media uploaded first
    const run: OutboxRecord[] = [];
    const sizes: number[] = [];
    const inRun = new Set<number>();
    let failed: unknown = null;
    for (const r of free.filter(x => x.seq >= head!.seq)) {
      if (run.length >= limit) break;
      if (skip.has(r.seq) || (r !== head && (await waiting(host, r, byCid, inRun)))) continue;
      if (r.lane === 'B' || !due(r)) break;
      if (mem.split.has(r.seq) && run.length) break;
      let secret = await openSecret(core, r);
      if (!secret) {
        await settle(host, r.seq, 'REJECTED', { code: CLIENT_CODE.corrupt });
        continue;
      }
      const m = await ensureMedia(host, r, secret);
      if (!m.ok) {
        if (!run.length) failed = m.error;
        break;
      }
      secret = m.secret;
      const cur = (await core.db.get('outbox', r.seq)) ?? r;
      run.push(cur);
      inRun.add(cur.seq);
      sizes.push(jsonBytes(batchEventOf(cur, secret.payload)));
      if (mem.split.has(r.seq)) break;
    }
    if (failed) {
      const res = await itemFailed(host, head, failed);
      if (res.outcome === 'stop') return;
      continue;
    }
    if (!run.length) break;
    const n = cutBatch(sizes, limit);
    outcome = await runBatch(host, run.slice(0, n));
    if (outcome === 'stop') return;
  }
  await lateAttach(host);
}
