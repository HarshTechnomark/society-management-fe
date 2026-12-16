/**
 * Gate Home counters: `GET /gate/summary` plus what this tablet recorded and has not sent yet (BR-27-46: cached
 * counters offline). Only queued items change the numbers; applied ones are in the next summary.
 */
import type { OutboxView } from '@/lib/gate/engine.types';
import type { GateSummary, WalkInBody } from '@/types/gate';

const QUEUED = ['PENDING', 'SENDING', 'HELD'];

export interface LocalDelta {
  entered: number;
  exited: number;
  sos: number;
}

export function localDelta(items: readonly OutboxView[]): LocalDelta {
  const d: LocalDelta = { entered: 0, exited: 0, sos: 0 };
  for (const i of items) {
    if (!QUEUED.includes(i.status)) continue;
    if (i.type === 'PASS_ADMIT' || i.type === 'VISITOR_ENTRY_CHECK_IN') d.entered++;
    else if (i.type === 'VISITOR_ENTRY_CREATE') {
      if ((i.payload as Partial<WalkInBody>).admitMode !== 'REQUEST_APPROVAL') d.entered++;
    } else if (i.type === 'VISITOR_ENTRY_DECISION') {
      if ((i.payload as { decision?: string }).decision === 'PHONE_APPROVED') d.entered++;
    } else if (i.type === 'VISITOR_ENTRY_EXIT') d.exited++;
    else if (i.type === 'SOS_RAISE') d.sos++;
  }
  return d;
}

export interface HomeCounters {
  insideNow: number | null;
  waitingNow: number | null;
  overstayNow: number | null;
  parcelsAtGate: number | null;
  openSos: number | null;
}

export function homeCounters(summary: GateSummary | null, d: LocalDelta): HomeCounters {
  const add = (v: number | undefined, delta: number) =>
    v === undefined ? (delta ? Math.max(0, delta) : null) : Math.max(0, v + delta);
  return {
    insideNow: add(summary?.insideNow, d.entered - d.exited),
    waitingNow: summary?.waitingNow ?? null,
    overstayNow: summary?.overstayNow ?? null,
    parcelsAtGate: summary?.parcelsAtGate ?? null,
    openSos: add(summary?.openSos, d.sos),
  };
}
