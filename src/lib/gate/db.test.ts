import { describe, expect, it } from 'vitest';
import { generateDataKey, sealRecord } from './crypto';
import {
  getMeta,
  GATE_DB_VERSION,
  MIGRATIONS,
  memoryGateStore,
  migrationSteps,
  refId,
  setMeta,
  STORE_NAMES,
  STORE_SCHEMA,
  type OutboxRecord,
} from './db';

const sealed = { iv: new Uint8Array(12), ct: new ArrayBuffer(16) };
const item = (seq: number, over: Partial<OutboxRecord> = {}): OutboxRecord => ({
  seq,
  clientEventId: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
  lane: 'A',
  type: 'VISITOR_ENTRY_EXIT',
  status: 'PENDING',
  priority: false,
  attempts: 0,
  nextAttemptAt: 0,
  deviceRecordedAt: '2026-11-05T09:00:00.000Z',
  recordedByUserId: null,
  targetClientEventId: null,
  targetId: 9031,
  batchId: null,
  resultEntityId: null,
  resultCode: null,
  timeSuspect: false,
  photoLocalId: null,
  createdAt: 0,
  updatedAt: 0,
  sealed,
  ...over,
});

describe('sa_gate schema (spec 7.3, BR-27-65)', () => {
  it('has the ten stores with their keys and indexes, version 1', () => {
    expect(GATE_DB_VERSION).toBe(1);
    expect(STORE_NAMES).toEqual([
      'meta',
      'keys',
      'ref',
      'outbox',
      'batches',
      'media',
      'drafts',
      'guards',
      'logbook',
      'quarantine',
    ]);
    expect(STORE_SCHEMA.outbox.keyPath).toBe('seq');
    expect(STORE_SCHEMA.outbox.indexes).toContainEqual({
      name: 'clientEventId',
      keyPath: 'clientEventId',
      unique: true,
    });
    expect(STORE_SCHEMA.media.indexes.map(i => i.name)).toEqual(['ownerClientEventId', 'status']);
    expect(STORE_SCHEMA.ref.indexes.map(i => i.name)).toEqual(['dataset']);
    expect(refId('units', 3)).toBe('units:3');
  });

  it('runs each migration step once, in order, from the old version', () => {
    expect(migrationSteps(0, 1)).toEqual([1]);
    expect(migrationSteps(1, 1)).toEqual([]);
    expect(migrationSteps(1, 3)).toEqual([2, 3]);
    expect(Object.keys(MIGRATIONS)).toEqual(['1']);
  });
});

describe('memory GateStore', () => {
  it('puts, gets and lists by key and by index', async () => {
    const db = memoryGateStore();
    await db.put('outbox', item(2, { status: 'REJECTED' }));
    await db.put('outbox', item(1));
    await db.put('outbox', item(3));
    expect((await db.getAll('outbox')).map(r => r.seq)).toEqual([1, 2, 3]);
    expect((await db.getAll('outbox', { index: 'status', only: 'PENDING' })).map(r => r.seq)).toEqual([1, 3]);
    expect(await db.count('outbox', { index: 'status', only: 'REJECTED' })).toBe(1);
    expect((await db.get('outbox', 2))?.status).toBe('REJECTED');
    expect(await db.get('outbox', 9)).toBeUndefined();
  });

  it('refuses a duplicate clientEventId (unique index) and a duplicate key on add', async () => {
    const db = memoryGateStore();
    await db.add('outbox', item(1));
    await expect(db.add('outbox', item(1))).rejects.toMatchObject({ name: 'ConstraintError' });
    await expect(db.put('outbox', item(2, { clientEventId: item(1).clientEventId }))).rejects.toMatchObject({
      name: 'ConstraintError',
    });
    await db.put('outbox', item(1, { status: 'APPLIED' }));
    expect((await db.get('outbox', 1))?.status).toBe('APPLIED');
  });

  it('writes several stores atomically: all or nothing', async () => {
    const db = memoryGateStore();
    await setMeta(db, 'seqCounter', 10);
    await db.write(['meta', 'outbox'], async tx => {
      const n = ((await getMeta(tx, 'seqCounter')) ?? 0) + 1;
      await setMeta(tx, 'seqCounter', n);
      await tx.add('outbox', item(n));
    });
    expect(await getMeta(db, 'seqCounter')).toBe(11);
    await expect(
      db.write(['meta', 'outbox'], async tx => {
        await setMeta(tx, 'seqCounter', 12);
        await tx.add('outbox', item(11));
      }),
    ).rejects.toMatchObject({ name: 'ConstraintError' });
    expect(await getMeta(db, 'seqCounter')).toBe(11);
    expect(await db.count('outbox')).toBe(1);
  });

  it('keeps CryptoKey objects and sealed buffers usable', async () => {
    const db = memoryGateStore();
    const key = await generateDataKey();
    await db.put('keys', { id: 'sa_gate_key', key, createdAt: 1 });
    const s = await sealRecord(key, 'ref', 'units:0', [{ id: 1 }]);
    await db.put('ref', { id: 'units:0', dataset: 'units', chunk: 0, count: 1, updatedAt: 1, sealed: s });
    const back = await db.get('keys', 'sa_gate_key');
    expect(back?.key.algorithm).toMatchObject({ name: 'AES-GCM' });
    expect((await db.getAll('ref', { index: 'dataset', only: 'units' })).length).toBe(1);
    await db.clear('ref');
    expect(await db.count('ref')).toBe(0);
    await db.delete('keys', 'sa_gate_key');
    expect(await db.get('keys', 'sa_gate_key')).toBeUndefined();
  });

  it('answers index ranges in index order with a limit', async () => {
    const db = memoryGateStore();
    for (const [seq, at] of [
      [1, 300],
      [2, 100],
      [3, 200],
    ])
      await db.put('outbox', item(seq, { nextAttemptAt: at }));
    const due = await db.getAll('outbox', { index: 'nextAttemptAt', upper: 250, limit: 5 });
    expect(due.map(r => r.seq)).toEqual([2, 3]);
    await expect(db.getAll('outbox', { index: 'nope', only: 1 })).rejects.toThrow();
  });
});
