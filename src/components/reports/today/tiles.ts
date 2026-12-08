/**
 * Part a helpers for the Today tiles (spec 8.1, 5.5, 11.1): the KPI behind each tile (trend drawer), labels of
 * plan-locked tiles, and the secondary line text.
 */
import type { TileKey, TodayTile } from '@/types/reports';
import { unitValue } from '../format';

/** Tile → KPI registry key (spec 5.5) whose trend the drawer shows; `approvals.pending` has none (never snapshotted). */
export const TILE_KPI: Partial<Record<TileKey, string>> = {
  'collection.today': 'collection.today_paise',
  'collection.month': 'collection.month_efficiency_bp',
  'dues.outstanding': 'dues.outstanding_paise',
  'issues.open': 'issues.open',
  'visitors.today': 'visitors.entries',
  'staff.present': 'staff.present',
  'compliance.expiring': 'compliance.expiring',
};
export const tileKpi = (key: string): string | null => TILE_KPI[key as TileKey] ?? null;

/** Labels of the eight tiles, for `locked` entries (the API sends only `{ key, featureKey }`). */
export const TILE_LABEL: Record<TileKey, string> = {
  'collection.today': 'Collected today',
  'collection.month': 'This month',
  'dues.outstanding': 'Outstanding dues',
  'issues.open': 'Open issues',
  'approvals.pending': 'Pending approvals',
  'visitors.today': 'Visitors today',
  'staff.present': 'Staff present',
  'compliance.expiring': 'Expiring compliance',
};
export const tileLabel = (key: string) => TILE_LABEL[key as TileKey] ?? key;

/** Subscription page, where a plan-locked tile points. */
export const PLANS_HREF = '/admin/settings/subscription';

/** "₹2.6 L of ₹3 L", "14 flats overdue", "of 12 scheduled", "No bills yet" (edge case 1); null when there is nothing to add. */
export function secondaryText(t: TodayTile): string | null {
  if (t.state !== 'OK') return null;
  if (t.key === 'collection.month' && t.value === null) return 'No bills yet';
  const s = t.secondary;
  if (!s) return null;
  const v = unitValue(s.value, s.unit, true);
  if (s.of !== null && s.of !== undefined) return `${v} of ${unitValue(s.of, s.unit, true)}`;
  // Staff present: `{ label: 'scheduled', value: shiftsScheduled }` (BE 24.1) → "of 12 scheduled".
  if (t.key === 'staff.present' && s.label === 'scheduled') return `of ${v} scheduled`;
  return s.label ? `${v} ${s.value === 1 ? singular(s.label) : s.label}` : v;
}

/** "flats overdue" → "flat overdue" for exactly one (the API sends the plural label). */
const SINGULAR: Record<string, string> = {
  flats: 'flat',
  rows: 'row',
  visitors: 'visitor',
  issues: 'issue',
  items: 'item',
  guards: 'guard',
  payments: 'payment',
};
const singular = (label: string) => label.replace(/^(\w+)/, w => SINGULAR[w] ?? w);
