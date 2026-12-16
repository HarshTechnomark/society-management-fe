/** Recent visitors strip (BR-27-60): the last 10 different visitors recorded on this tablet, newest first. */
import type { OutboxView } from '@/lib/gate/engine.types';
import type { VisitorType, WalkInBody } from '@/types/gate';
import { normaliseMobile } from './normalise';

export interface RecentVisitor {
  key: string;
  name: string;
  mobile: string | null;
  visitorType: VisitorType;
  unitIds: number[];
  purpose: string | null;
  vehicleNumber: string | null;
}

export function recentVisitors(items: readonly OutboxView[], limit = 10): RecentVisitor[] {
  const out: RecentVisitor[] = [];
  const seen = new Set<string>();
  const creates = items
    .filter(i => i.type === 'VISITOR_ENTRY_CREATE' && i.status !== 'DISCARDED')
    .sort((a, b) => b.seq - a.seq);
  for (const item of creates) {
    const p = item.payload as Partial<WalkInBody>;
    if (!p.name) continue;
    const mobile = normaliseMobile(p.mobile);
    const key = mobile ?? `name:${p.name.trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      key,
      name: p.name,
      mobile,
      visitorType: p.visitorType ?? 'GUEST',
      unitIds: p.unitIds ?? [],
      purpose: p.purpose ?? null,
      vehicleNumber: p.vehicleNumber ?? null,
    });
    if (out.length >= limit) break;
  }
  return out;
}
