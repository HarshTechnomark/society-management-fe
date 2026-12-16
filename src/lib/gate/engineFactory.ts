/**
 * Which `GateEngine` the console runs. Until part b (27.3) lands this is an INTERIM online-only engine: the fake
 * engine with a responder that calls the real online route of each item (spec 27 8.9) through the gate fetch
 * wrapper, and the shared clock and connectivity fed into its state. Nothing is replayed after a network error.
 *
 * `createEngine()` now returns the real engine of part b (`src/lib/gate/engine/*`).
 */
import { OUTBOX_ROUTES, type OutboxItemType } from '@/types/gate';
import { gateApi } from './api';
import { gateClock } from './clock';
import { gateConnectivity } from './connectivity';
import type { GateEngine, RecordOptions } from './engine.types';
import { createGateEngine } from './engine';
import { createFakeEngine, type FakeEngine } from './fakeEngine';

/** The online route of an outbox item with `:id` filled from `targetId`; null when the target is not known yet. */
export function routeOf(type: OutboxItemType, targetId?: number): string | null {
  const { path } = OUTBOX_ROUTES[type];
  if (!path.includes(':id')) return path;
  return targetId ? path.replace(':id', String(targetId)) : null;
}

async function sendOnline(type: OutboxItemType, payload: Record<string, unknown>, opts: RecordOptions) {
  const path = routeOf(type, opts.targetId);
  if (!path) throw new Error(`${type} needs targetId until the offline engine lands`);
  const key = typeof payload.clientEventId === 'string' ? payload.clientEventId : undefined;
  return gateApi<unknown>(path, {
    method: 'POST',
    body: payload,
    idempotencyKey: OUTBOX_ROUTES[type].idempotent ? key : undefined,
  });
}

/** The interim engine (exported for tests). */
export function createInterimEngine(): FakeEngine {
  const engine = createFakeEngine({ online: true, respond: sendOnline, now: () => gateClock.now() });
  const sync = () => {
    const clock = gateClock.snapshot();
    engine.fake.setState({
      connectivity: gateConnectivity.get(),
      blocked: gateConnectivity.getFacts().blocked,
      clock: { trust: clock.trust, offsetMs: clock.offsetMs, measuredAt: clock.measuredAt },
    });
  };
  gateConnectivity.subscribe(sync);
  gateClock.subscribe(sync);
  sync();
  return engine;
}

/** The real offline engine (part b, `engine/*`). The interim engine above stays for reference and its tests. */
export function createEngine(): GateEngine {
  return createGateEngine();
}
