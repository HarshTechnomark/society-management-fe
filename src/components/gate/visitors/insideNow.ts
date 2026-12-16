/**
 * Inside Now rows (spec 27 11.2, BR-27-46): the server list (online) or the cached `insideNow` (offline, cache
 * FRESH), plus entries recorded on this tablet that the server does not know yet, minus exits recorded here.
 */
import type { CachedPass, InsideNowItem, OutboxView } from '@/lib/gate/engine.types';
import type { PassAdmitBody, WalkInBody } from '@/types/gate';
import { passIdOfToken } from '../pass/passCheck';

export interface InsideRow {
  /** `e:<entryId>` or `c:<clientEventId>`. */
  key: string;
  entryId: number | null;
  clientEventId: string | null;
  visitorName: string | null;
  unitLabel: string | null;
  checkedInAt: string | null;
  mobileMasked: string | null;
  /** Recorded on this tablet and not sent yet. */
  local: boolean;
}

const QUEUED = ['PENDING', 'SENDING', 'HELD'];
const GONE = ['REJECTED', 'DISCARDED', 'EXPIRED'];

export const rowKey = (r: { entryId: number | null; clientEventId: string | null }): string =>
  r.entryId !== null ? `e:${r.entryId}` : `c:${r.clientEventId}`;

/** Target of an exit item (real engine views carry `targetId` / `targetClientEventId`). */
function exitTargets(items: readonly OutboxView[]): Set<string> {
  const out = new Set<string>();
  for (const i of items) {
    if (i.type !== 'VISITOR_ENTRY_EXIT' || GONE.includes(i.status)) continue;
    const v = i as OutboxView & { targetId?: number | null; targetClientEventId?: string | null };
    if (v.targetId) out.add(`e:${v.targetId}`);
    if (v.targetClientEventId) out.add(`c:${v.targetClientEventId}`);
  }
  return out;
}

export function mergeInside(input: {
  server: readonly (InsideNowItem & { mobileMasked?: string | null })[];
  outbox: readonly OutboxView[];
  unitLabels: ReadonlyMap<number, string>;
  passes: readonly CachedPass[];
  /** Applied local entries newer than this (ms) are not in the server list yet. */
  since: number | null;
  /** Exits recorded in this session (keys of `rowKey`). */
  exited: ReadonlySet<string>;
}): InsideRow[] {
  const rows: InsideRow[] = input.server.map(s => ({
    key: rowKey(s),
    entryId: s.entryId,
    clientEventId: s.clientEventId,
    visitorName: s.visitorName,
    unitLabel: s.unitLabel,
    checkedInAt: s.checkedInAt,
    mobileMasked: s.mobileMasked ?? null,
    local: false,
  }));
  const known = new Set(rows.map(r => r.key));
  for (const i of input.outbox) {
    const queued = QUEUED.includes(i.status);
    const fresh =
      i.status === 'APPLIED' && input.since !== null && Date.parse(i.deviceRecordedAt) > input.since;
    if (!queued && !fresh) continue;
    const entryId = i.resultEntityId ?? null;
    const key = entryId !== null ? `e:${entryId}` : `c:${i.clientEventId}`;
    if (known.has(key)) continue;
    if (i.type === 'VISITOR_ENTRY_CREATE') {
      const p = i.payload as Partial<WalkInBody>;
      if (p.admitMode === 'REQUEST_APPROVAL') continue;
      const unitId = p.unitIds?.[0];
      rows.push({
        key,
        entryId,
        clientEventId: i.clientEventId,
        visitorName: p.name ?? null,
        unitLabel: unitId ? (input.unitLabels.get(unitId) ?? null) : null,
        checkedInAt: i.deviceRecordedAt,
        mobileMasked: null,
        local: queued,
      });
    } else if (i.type === 'PASS_ADMIT') {
      const p = i.payload as Partial<PassAdmitBody>;
      const passId = p.qrToken ? passIdOfToken(p.qrToken) : null;
      const pass = passId ? input.passes.find(x => x.id === passId) : undefined;
      rows.push({
        key,
        entryId,
        clientEventId: i.clientEventId,
        visitorName: pass?.visitorName ?? null,
        unitLabel: pass?.unitId ? (input.unitLabels.get(pass.unitId) ?? null) : null,
        checkedInAt: i.deviceRecordedAt,
        mobileMasked: null,
        local: queued,
      });
    } else continue;
    known.add(key);
  }
  const out = exitTargets(input.outbox);
  return rows
    .filter(r => !out.has(r.key) && !input.exited.has(r.key))
    .sort((a, b) => (b.checkedInAt ?? '').localeCompare(a.checkedInAt ?? ''));
}
