/**
 * The outbox (spec 25 section 11.2, T25-47): writes made offline that are sent once when the app is online again.
 * Only complaints and building issues (module 15 create calls) and marking notifications read may wait here;
 * everything else fails fast offline with "Needs internet". Each entry keeps its body, the ids of files already
 * uploaded and ONE `Idempotency-Key`, reused on every attempt, so the server creates the record once (BR-25-21).
 * Entries are sent in order while the app is open; the resident sees "Waiting to send" chips and can delete one.
 */
import { useSyncExternalStore } from 'react';
import { ApiError, api } from '@/lib/apiClient';
import { sessionStore } from '@/lib/auth';
import { createStore } from '../store';
import { kv } from './idb';

export type OutboxKind = 'TICKET' | 'BUILDING_ISSUE' | 'MARK_READ';

export interface OutboxEntry {
  id: string;
  kind: OutboxKind;
  path: string;
  body: unknown;
  idempotencyKey: string;
  /** Files uploaded before the network went away (spec 11.2). */
  fileIds: number[];
  /** What the chip shows ("Leaking tap in kitchen"). */
  label: string;
  createdAt: number;
  userId: number | null;
  societyId: number | null;
  status: 'WAITING' | 'SENDING' | 'FAILED';
  /** API code when the server refused the entry (it then stays until the resident deletes it). */
  error: string | null;
}

/** The only writes allowed to wait (spec 11.2). */
const ALLOWED: Record<OutboxKind, RegExp> = {
  TICKET: /^\/me\/tickets$/,
  BUILDING_ISSUE: /^\/me\/building-issues$/,
  MARK_READ: /^\/notifications\/(?:\d{1,20}\/read|read-all)$/,
};

export const outboxAllows = (kind: OutboxKind, path: string): boolean => ALLOWED[kind]?.test(path) ?? false;

const db = () => kv<OutboxEntry>('outbox');
export const outboxStore = createStore<OutboxEntry[]>([]);

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `k-${Date.now()}-${Math.random().toString(36).slice(2)}`;
/** One key per user intent (BR-25-21). */
export const newIdempotencyKey = newId;

const byAge = (a: OutboxEntry, b: OutboxEntry) => a.createdAt - b.createdAt || a.id.localeCompare(b.id);

/** Entries of the signed-in user and active society, oldest first. */
export async function loadOutbox(): Promise<OutboxEntry[]> {
  const me = sessionStore.get();
  const all = (await db().all()).sort(byAge);
  const mine = all.filter(
    e => !me || (e.userId === me.user.id && (e.societyId ?? null) === (me.activeSocietyId ?? null)),
  );
  outboxStore.set(mine);
  return mine;
}

export interface QueueInput {
  kind: OutboxKind;
  path: string;
  body: unknown;
  label: string;
  fileIds?: number[];
  /** Reuse the key of the attempt that failed, so a request that did reach the server is not created twice. */
  idempotencyKey?: string;
}

export async function enqueue(input: QueueInput, now = Date.now()): Promise<OutboxEntry> {
  if (!outboxAllows(input.kind, input.path)) throw new Error(`Outbox does not take ${input.path}`);
  const me = sessionStore.get();
  const entry: OutboxEntry = {
    id: newId(),
    kind: input.kind,
    path: input.path,
    body: input.body,
    idempotencyKey: input.idempotencyKey ?? newId(),
    fileIds: input.fileIds ?? [],
    label: input.label,
    createdAt: now,
    userId: me?.user.id ?? null,
    societyId: me?.activeSocietyId ?? null,
    status: 'WAITING',
    error: null,
  };
  await db().put(entry.id, entry);
  await loadOutbox();
  return entry;
}

export async function removeOutboxEntry(id: string): Promise<void> {
  await db().delete(id);
  await loadOutbox();
}

export async function clearOutbox(): Promise<void> {
  await db().clear();
  outboxStore.set([]);
}

/** A failure that means "no network" (the request may or may not have reached the server). */
export const isNetworkFailure = (e: unknown): boolean =>
  (e instanceof ApiError && (e.status === 0 || e.code === 'NETWORK_ERROR')) ||
  (e instanceof TypeError && /fetch|network/i.test(e.message));

export type Sender = (e: OutboxEntry) => Promise<unknown>;
const defaultSend: Sender = e =>
  api(e.path, { method: 'POST', body: e.body, idempotencyKey: e.idempotencyKey });

let flushing: Promise<number> | null = null;

/**
 * Sends the waiting entries in order, once each. Stops at the first network failure (the rest stay WAITING); an
 * entry the server refuses becomes FAILED with its code and the next one is tried. Returns the number sent.
 */
export function flushOutbox(send: Sender = defaultSend): Promise<number> {
  flushing ??= (async () => {
    let sent = 0;
    for (const entry of await loadOutbox()) {
      if (entry.status === 'FAILED') continue;
      await db().put(entry.id, { ...entry, status: 'SENDING' });
      try {
        await send(entry);
        await db().delete(entry.id);
        sent++;
      } catch (e) {
        if (isNetworkFailure(e)) {
          await db().put(entry.id, { ...entry, status: 'WAITING' });
          break;
        }
        await db().put(entry.id, {
          ...entry,
          status: 'FAILED',
          error: e instanceof ApiError ? e.code : 'INTERNAL_ERROR',
        });
      }
    }
    await loadOutbox();
    return sent;
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

/**
 * Sends now, or keeps the write in the outbox when there is no network. `sendNow(key)` must send the request with
 * that `Idempotency-Key`; the same key is stored, so a retry of a request that did arrive is not created twice.
 */
export async function sendOrQueue<T>(
  input: Omit<QueueInput, 'idempotencyKey'>,
  sendNow: (idempotencyKey: string) => Promise<T>,
): Promise<{ queued: false; result: T } | { queued: true; entry: OutboxEntry }> {
  const key = newId();
  if (offline()) return { queued: true, entry: await enqueue({ ...input, idempotencyKey: key }) };
  try {
    return { queued: false, result: await sendNow(key) };
  } catch (e) {
    if (!isNetworkFailure(e)) throw e;
    return { queued: true, entry: await enqueue({ ...input, idempotencyKey: key }) };
  }
}

/** Waiting entries, optionally of one kind (the "Waiting to send" chips). */
export function useOutbox(kind?: OutboxKind): OutboxEntry[] {
  const all = useSyncExternalStore(outboxStore.subscribe, outboxStore.get, outboxStore.get);
  return kind ? all.filter(e => e.kind === kind) : all;
}
