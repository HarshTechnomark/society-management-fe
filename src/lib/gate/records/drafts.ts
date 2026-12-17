/**
 * Small sealed values of the 27.7 screens in the `drafts` store under `__records:<name>` (batch history, the handover
 * summary of the incoming guard), sealed with `sa_gate_key` (BR-27-13). Apart from `./store` (the logbook copies) so
 * the first screen does not carry the logbook code (BR-27-64).
 */
import { openRecord, sealRecord } from '@/lib/gate/crypto';
import type { GateEngine } from '@/lib/gate/engine.types';

export type RecordsDraft = 'batches' | 'handover';
const draftId = (name: RecordsDraft) => `__records:${name}`;

export interface StoredValue<T> {
  value: T;
  savedAt: number;
}

export async function saveDraft<T>(engine: GateEngine, name: RecordsDraft, value: T): Promise<void> {
  const key = await engine.dataKey();
  if (!key) return;
  const db = await engine.db();
  const id = draftId(name);
  const sealed = await sealRecord(key, 'drafts', id, value);
  await db.put('drafts', { screen: id, updatedAt: Date.now(), sealed });
}

export async function loadDraft<T>(engine: GateEngine, name: RecordsDraft): Promise<StoredValue<T> | null> {
  const key = await engine.dataKey();
  if (!key) return null;
  const db = await engine.db();
  const id = draftId(name);
  const row = await db.get('drafts', id);
  if (!row) return null;
  try {
    return { value: await openRecord<T>(key, 'drafts', id, row.sealed), savedAt: row.updatedAt };
  } catch {
    await db.delete('drafts', id).catch(() => undefined);
    return null;
  }
}

export async function deleteDraft(engine: GateEngine, name: RecordsDraft): Promise<void> {
  try {
    await (await engine.db()).delete('drafts', draftId(name));
  } catch {
    /* nothing stored */
  }
}
