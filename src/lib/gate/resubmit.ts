'use client';
/**
 * Edit and resubmit on the same screen (spec 27 BR-27-31). A direct send refused online stays in the outbox as
 * REJECTED (the failure queue). When the guard fixes the form and sends again for the same thing (same `slot`:
 * the same form, or the same parcel / key / person), the old refused item is DISCARDED (reason MISTAKE, linked to the
 * new item), so the strip does not keep "Failed (n)" for a problem the guard already fixed. A different slot never
 * discards: a refused collect of parcel A stays when parcel B is collected. The slot defaults to the type plus the
 * target (`targetId` / `targetClientEventId`), or the type alone for a new record; pass one when the payload names
 * the subject (staff person, patrol checkpoint, roll-call flat). One tracker per engine, so a form closed and opened
 * again still replaces its refused item.
 *
 * The Failure Queue's "Edit and resend" (27.7) names the refused item itself: `opts.replaces` is its
 * `clientEventId` (DISCARDED with reason MISTAKE and the link once the new event is recorded, whatever its result),
 * and `opts.deviceRecordedAt` keeps the time of the physical event (BR-27-22, 5.9).
 */
import type { OutboxItemType, OutboxPayload } from '@/types/gate';
import type { GateEngine, RecordOptions, RecordResult } from './engine.types';
import { useGateEngine } from './GateProvider';

export interface ResubmitOptions extends RecordOptions {
  /** `clientEventId` of the refused item this event replaces (Failure Queue "Edit and resend"). */
  replaces?: string;
}

export interface Resubmit {
  record<T extends OutboxItemType>(
    type: T,
    payload: OutboxPayload<T>,
    opts?: ResubmitOptions,
    slot?: string,
  ): Promise<RecordResult<T>>;
}

export function resubmitTracker(engine: Pick<GateEngine, 'recordEvent' | 'discard'>): Resubmit {
  const refused = new Map<string, string>();
  return {
    async record(type, payload, opts, slotName) {
      const { replaces, ...recordOpts } = opts ?? {};
      const slot = slotName ?? `${type}:${recordOpts.targetId ?? recordOpts.targetClientEventId ?? 'new'}`;
      const r = await engine.recordEvent(type, payload, recordOpts);
      const prev = new Set([refused.get(slot), replaces]);
      if (r.status === 'REJECTED') refused.set(slot, r.clientEventId);
      else refused.delete(slot);
      for (const old of prev)
        if (old && old !== r.clientEventId)
          await engine
            .discard(old, 'MISTAKE', { linkedClientEventId: r.clientEventId })
            .catch(() => undefined);
      return r;
    },
  };
}

const trackers = new WeakMap<object, Resubmit>();

/** The tracker of the console's engine. */
export function useResubmit(): Resubmit {
  const engine = useGateEngine();
  let tracker = trackers.get(engine);
  if (!tracker) {
    tracker = resubmitTracker(engine);
    trackers.set(engine, tracker);
  }
  return tracker;
}
