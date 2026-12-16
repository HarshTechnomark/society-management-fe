/**
 * Chaos: random network failures (dropped requests, 500s, answers lost after the server applied them) and random
 * restarts while events are recorded. Every event must end APPLIED, CONFLICT or in the failure queue, none may be lost,
 * and the server applies each event exactly once (spec 27 BR-27-21 to 27-28, T27-39).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OutboxItemType } from '@/types/gate';
import { flush, makeHarness, T0, waitFor, type Harness } from './engine.testkit';

let h: Harness;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.setSystemTime(T0);
});
afterEach(async () => {
  h?.engine.stop();
  if (h) await waitFor(() => !h.engine.busy());
  await flush(60);
  vi.useRealTimers();
});

/** Deterministic PRNG (mulberry32). */
function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe.each([1, 7, 42])('chaos (seed %i)', seed => {
  it('loses nothing and applies each event once', async () => {
    const rand = rng(seed);
    h = await makeHarness();
    const recorded = new Map<string, OutboxItemType>();
    const creates: string[] = [];
    let faults = 0;
    let restarts = 0;
    // the server rejects names containing "bad" (a real rejection, not a network fault)
    h.server.reject = (_t, p) =>
      typeof p.name === 'string' && p.name.includes('bad') ? 'UNIT_NOT_FOUND' : null;
    const faulty = () => {
      h.server.chaos = req => {
        if (req.path === '/gate/console/config' || req.path === '/gate/bootstrap') return null;
        const x = rand();
        const f = x < 0.2 ? 'down' : x < 0.3 ? '500' : x < 0.4 ? 'lost' : null;
        if (f) faults++;
        return f;
      };
    };
    faulty();

    for (let step = 0; step < 60; step++) {
      const x = rand();
      try {
        if (x < 0.35) {
          const r = await h.engine.recordEvent('VISITOR_ENTRY_CREATE', {
            clientEventId: '',
            visitorType: 'GUEST',
            name: rand() < 0.15 ? `bad ${step}` : `Guest ${step}`,
            unitIds: [412],
            admitMode: 'GUARD_DISCRETION',
          });
          recorded.set(r.clientEventId, 'VISITOR_ENTRY_CREATE');
          creates.push(r.clientEventId);
        } else if (x < 0.6 && creates.length) {
          const target = creates[Math.floor(rand() * creates.length)];
          const r = await h.engine.recordEvent('VISITOR_ENTRY_EXIT', {}, { targetClientEventId: target });
          recorded.set(r.clientEventId, 'VISITOR_ENTRY_EXIT');
        } else if (x < 0.7) {
          const r = await h.engine.recordEvent('BUILDING_ISSUE', { title: `Issue ${step}` });
          recorded.set(r.clientEventId, 'BUILDING_ISSUE');
        } else if (x < 0.75) {
          const r = await h.engine.recordEvent('SOS_RAISE', { clientEventId: '', category: 'OTHER' });
          recorded.set(r.clientEventId, 'SOS_RAISE');
        } else if (x < 0.85) {
          await h.advance(Math.floor(rand() * 20_000));
        } else if (x < 0.92) {
          await h.engine.syncNow();
        } else {
          h = await h.restart();
          restarts++;
          faulty();
        }
      } catch (e) {
        throw new Error(`step ${step}: ${(e as Error).message}`);
      }
    }

    // the network comes back for good
    h.server.chaos = () => null;
    h.env.online = true;
    h.conn.hint(true);
    for (let i = 0; i < 5; i++) {
      await h.engine.syncNow();
      await h.advance(1_000);
    }

    const rows = await h.engine.listOutbox();
    const byCid = new Map(rows.map(r => [r.clientEventId, r]));
    for (const [cid, type] of recorded) {
      const row = byCid.get(cid);
      expect(row, `${type} ${cid} lost`).toBeDefined();
      expect(
        ['APPLIED', 'CONFLICT', 'REJECTED', 'EXPIRED', 'SUPERSEDED'],
        `${type} ${row!.status}`,
      ).toContain(row!.status);
      if (row!.status === 'APPLIED') expect(h.server.applied.has(cid), `${cid} not on server`).toBe(true);
      if (row!.status === 'REJECTED')
        expect(['UNIT_NOT_FOUND', 'TARGET_REJECTED']).toContain(row!.resultCode);
    }
    expect(h.engine.getState().counts.queued).toBe(0);
    expect(faults).toBeGreaterThan(5);
    expect(restarts + recorded.size).toBeGreaterThan(20);
    // exactly once: every applied event has one server record, and nothing unknown was applied
    for (const cid of h.server.applied.keys())
      if (!recorded.has(cid) && !cid.startsWith('/')) expect(byCid.has(cid)).toBe(true);
    expect(await h.store.count('batches', { index: 'status', only: 'SENT' })).toBe(0);
  }, 60_000);
});
