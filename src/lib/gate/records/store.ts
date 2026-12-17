/**
 * Local storage of the 27.7 screens, all sealed with `sa_gate_key` (BR-27-13) and wiped with the other reference
 * data on revoke and when the cache becomes WIPED (`logbook` and `drafts` are `REFERENCE_STORES`):
 *
 * - `logbook` store (spec 7.3): local events by `clientEventId` (a display copy, `LocalLogEntry`) and the last server
 *   pages by `entry:<id>`, both kept 7 days. The outbox deletes applied items after 24 hours; the copies keep them
 *   in the logbook for the whole week.
 * - `drafts` store: small sealed values of these screens under `__records:<name>` (batch history, the handover
 *   summary of the incoming guard).
 */
import { openRecord, sealRecord } from '@/lib/gate/crypto';
import type { GateEngine, OutboxView } from '@/lib/gate/engine.types';
import type { EntryDto } from '@/types/gate';
import { localEntryOf, LOGBOOK_MS, type LocalLogEntry } from './logbook';

// drafts values live in `./drafts` (small, on the first screen through the handover inbox; BR-27-64)
export { deleteDraft, loadDraft, saveDraft, type RecordsDraft, type StoredValue } from './drafts';

// ------------------------------------------------------------------ logbook store

interface StoredEntry {
  entry: EntryDto;
  savedAt: number;
}

/** What was written last per engine (id → status), so a repeat run writes only changes. */
const written = new WeakMap<GateEngine, Map<string, string>>();

/**
 * Copies outbox items into the `logbook` store (new items and status changes only). `views` defaults to the whole
 * outbox. DISCARDED items are not copied. Errors are swallowed: the logbook is a convenience.
 */
export async function keepLocalCopies(engine: GateEngine, views?: OutboxView[]): Promise<number> {
  try {
    const key = await engine.dataKey();
    if (!key) return 0;
    const list = views ?? (await engine.listOutbox());
    const db = await engine.db();
    let map = written.get(engine);
    if (!map) {
      map = new Map();
      written.set(engine, map);
    }
    let n = 0;
    const floor = Date.now() - LOGBOOK_MS;
    for (const v of list) {
      if (v.status === 'DISCARDED') continue;
      const at = Date.parse(v.deviceRecordedAt);
      if (!Number.isFinite(at) || at < floor) continue;
      const sig = `${v.status}:${v.resultCode ?? ''}:${v.resultEntityId ?? ''}`;
      if (map.get(v.clientEventId) === sig) continue;
      const entry = localEntryOf(v);
      const sealed = await sealRecord(key, 'logbook', v.clientEventId, entry);
      await db.put('logbook', { id: v.clientEventId, at, kind: v.type, sealed });
      map.set(v.clientEventId, sig);
      n++;
    }
    return n;
  } catch {
    return 0;
  }
}

/** Stores server rows (`entry:<id>`) for offline reading. */
export async function keepServerRows(engine: GateEngine, entries: readonly EntryDto[]): Promise<void> {
  try {
    const key = await engine.dataKey();
    if (!key) return;
    const db = await engine.db();
    const now = Date.now();
    for (const e of entries) {
      const id = `entry:${e.id}`;
      const at = Date.parse(e.createdAt);
      const sealed = await sealRecord(key, 'logbook', id, { entry: e, savedAt: now } satisfies StoredEntry);
      await db.put('logbook', { id, at: Number.isFinite(at) ? at : now, kind: 'ENTRY', sealed });
    }
  } catch {
    /* memory only */
  }
}

export interface StoredLogbook {
  local: LocalLogEntry[];
  server: EntryDto[];
  /** When the newest stored server page was fetched (null: none stored). */
  serverSavedAt: number | null;
}

/** Everything stored in the last 7 days; older rows and rows that do not decrypt are deleted. */
export async function readStoredLogbook(engine: GateEngine, now = Date.now()): Promise<StoredLogbook> {
  const out: StoredLogbook = { local: [], server: [], serverSavedAt: null };
  try {
    const key = await engine.dataKey();
    if (!key) return out;
    const db = await engine.db();
    const rows = await db.getAll('logbook');
    const floor = now - LOGBOOK_MS;
    for (const r of rows) {
      if (r.at < floor) {
        await db.delete('logbook', r.id).catch(() => undefined);
        continue;
      }
      try {
        if (r.id.startsWith('entry:')) {
          const s = await openRecord<StoredEntry>(key, 'logbook', r.id, r.sealed);
          out.server.push(s.entry);
          out.serverSavedAt = Math.max(out.serverSavedAt ?? 0, s.savedAt);
        } else out.local.push(await openRecord<LocalLogEntry>(key, 'logbook', r.id, r.sealed));
      } catch {
        await db.delete('logbook', r.id).catch(() => undefined);
      }
    }
  } catch {
    /* nothing stored */
  }
  return out;
}
