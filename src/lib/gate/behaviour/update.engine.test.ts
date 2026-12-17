/**
 * BR-27-66 with the real engine: a required update reloads the console, and the queued entries must survive it. The
 * outbox lives in IndexedDB (here the in-memory store behind the same interface); the reload is a new engine over
 * the same store (`Harness.restart`).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flush, makeHarness, T0, waitFor, type Harness } from '../engine/engine.testkit';
import { applyUpdate, settleEngine, type RegistrationLike, type SwContainerLike } from './update';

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

function waitingWorker() {
  const listeners: (() => void)[] = [];
  const container: SwContainerLike = {
    controller: {},
    addEventListener: (_t, fn) => listeners.push(fn),
    removeEventListener: () => undefined,
  };
  const worker = {
    state: 'installed',
    postMessage: vi.fn(() => listeners.forEach(fn => fn())),
    addEventListener: () => undefined,
  };
  const reg: RegistrationLike = { waiting: worker, installing: null, addEventListener: () => undefined };
  return { reg, container, worker };
}

describe('required update reload (BR-27-66) keeps the outbox', () => {
  it('entries queued offline, and one cut while sending, are all there after the reload and sent once', async () => {
    h = await makeHarness();
    h.server.down = true;
    const recorded: string[] = [];
    for (let i = 0; i < 3; i++) {
      const r = await h.engine.recordEvent('VISITOR_ENTRY_CREATE', {
        clientEventId: '',
        visitorType: 'GUEST',
        name: `Guest ${i}`,
        unitIds: [412],
        admitMode: 'GUARD_DISCRETION',
      });
      recorded.push(r.clientEventId);
    }
    // the network is back, but the answer of the next send is lost after the server applied it
    h.server.down = false;
    let lose = true;
    h.server.chaos = () => (lose ? ((lose = false), 'lost') : null);
    await h.engine.syncNow().catch(() => undefined);
    await flush();
    // a send reached the server, which applied it, and its answer was cut
    expect(lose).toBe(false);
    expect(h.server.applied.size).toBeGreaterThan(0);

    const { reg, container, worker } = waitingWorker();
    let reloaded: Promise<Harness> | null = null;
    await applyUpdate({
      reg,
      container,
      settle: () => settleEngine(h.engine, 0),
      reload: () => {
        reloaded = h.restart();
      },
    });
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(reloaded).not.toBeNull();
    h = await reloaded!;

    // after the reload every entry is still in the outbox (none dropped), then each is applied exactly once
    const after = await h.engine.listOutbox();
    for (const cid of recorded) expect(after.find(i => i.clientEventId === cid)).toBeDefined();
    await h.engine.syncNow();
    await h.advance(2_000);
    const end = await h.engine.listOutbox();
    for (const cid of recorded) {
      expect(end.find(i => i.clientEventId === cid)?.status).toBe('APPLIED');
      expect(h.server.applied.has(cid)).toBe(true);
    }
    expect(h.server.applied.size).toBe(recorded.length);
  });

  it('settle waits for a send in flight before the new version takes over', async () => {
    const order: string[] = [];
    let busy = true;
    const engine = { busy: () => busy };
    setTimeout(() => {
      busy = false;
      order.push('settled');
    }, 250);
    const { reg, container } = waitingWorker();
    const done = applyUpdate({
      reg,
      container,
      settle: () => settleEngine(engine, 3_000, 50),
      reload: () => order.push('reload'),
    });
    await vi.advanceTimersByTimeAsync(400);
    await done;
    expect(order).toEqual(['settled', 'reload']);
  });
});
