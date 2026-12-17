/**
 * The INTERIM online-only engine used before part b (27.3): the fake engine with a responder that calls the real
 * online route of each item (spec 27 8.9). Kept for reference and its tests; the console runs `createEngine()`.
 */
import { OUTBOX_ROUTES, type OutboxItemType } from '@/types/gate';
import { gateApi } from './api';
import { gateClock } from './clock';
import { gateConnectivity } from './connectivity';
import type { RecordOptions } from './engine.types';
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
