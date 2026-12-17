/**
 * Gate Home tiles (spec 27 11.2): what each opens and what hides it. A tile is hidden when its plan feature
 * (`config.features`, spec 8.5) is off or the guard lacks its permission. Tiles of later sub-modules open the gate
 * pages that already exist (modules 15-20) or say "Coming soon" (`href: null`).
 */
import { PERMISSIONS, type PermissionKey } from '@/constants/permissions';
import type { MessageKey } from '@/lib/i18n';
import type { ConsoleFeatures } from '@/types/gate';

export interface TileDef {
  id: string;
  icon: string;
  titleKey: MessageKey;
  /** null = Coming soon. */
  href: string | null;
  feature?: keyof ConsoleFeatures;
  perm?: PermissionKey;
}

const P = PERMISSIONS.gate;

export const MAIN_TILES: TileDef[] = [
  {
    id: 'newVisitor',
    icon: '🙋',
    titleKey: 'gate.home.tile.newVisitor',
    href: '/gate/visitors/new',
    feature: 'walkIn',
    perm: P.visitors.create,
  },
  {
    id: 'scanPass',
    icon: '⌗',
    titleKey: 'gate.home.tile.scanPass',
    href: '/gate/pass',
    feature: 'preApproved',
    perm: P.visitors.create,
  },
  {
    id: 'delivery',
    icon: '📦',
    titleKey: 'gate.home.tile.delivery',
    href: '/gate/deliveries',
    feature: 'parcelRoom',
    perm: P.deliveries.view,
  },
  { id: 'inside', icon: '⇥', titleKey: 'gate.home.tile.inside', href: '/gate/inside', perm: P.visitors.view },
  {
    id: 'staff',
    icon: '🧹',
    titleKey: 'gate.home.tile.staff',
    href: '/gate/staff',
    feature: 'staffEntry',
    perm: P.staffEntry.create,
  },
  {
    id: 'vehicles',
    icon: '🚗',
    titleKey: 'gate.home.tile.vehicles',
    href: '/gate/vehicles',
    feature: 'vehicleLookup',
    perm: P.vehicles.view,
  },
  {
    id: 'patrol',
    icon: '🛡',
    titleKey: 'gate.home.tile.patrol',
    href: '/gate/patrol',
    feature: 'patrol',
    perm: P.patrol.view,
  },
  {
    id: 'incident',
    icon: '⚠',
    titleKey: 'gate.home.tile.incident',
    href: '/gate/incident',
    feature: 'incidents',
    perm: P.patrol.create,
  },
];

export const MORE_TILES: TileDef[] = [
  {
    id: 'staffInside',
    icon: '👥',
    titleKey: 'gate.home.tile.staffInside',
    href: '/gate/staff/inside',
    feature: 'staffEntry',
    perm: P.staffEntry.create,
  },
  {
    id: 'amenities',
    icon: '🏊',
    titleKey: 'gate.home.tile.amenities',
    href: '/gate/amenities',
    feature: 'amenityCheckIn',
    perm: P.amenities.view,
  },
  {
    id: 'parkingGuests',
    icon: '🅿',
    titleKey: 'gate.home.tile.parkingGuests',
    href: '/gate/parking/guests',
    feature: 'guestParking',
    perm: P.vehicles.view,
  },
  {
    id: 'parkingViolations',
    icon: '🚫',
    titleKey: 'gate.home.tile.parkingViolations',
    href: '/gate/parking/violations',
    feature: 'parkingFines',
    perm: P.vehicles.create,
  },
  {
    id: 'issues',
    icon: '🛠',
    titleKey: 'gate.home.tile.issues',
    href: '/gate/issues',
    feature: 'buildingIssues',
    perm: P.buildingIssues.create,
  },
  {
    id: 'emergency',
    icon: '📢',
    titleKey: 'gate.home.tile.emergency',
    href: '/gate/emergency',
    perm: P.sos.create,
  },
  {
    id: 'keys',
    icon: '🔑',
    titleKey: 'gate.home.tile.keys',
    href: '/gate/keys',
    feature: 'keysAndCards',
    perm: P.visitors.view,
  },
  {
    id: 'moves',
    icon: '🚚',
    titleKey: 'gate.daily.tile.moves',
    href: '/gate/moves',
    feature: 'moves',
    perm: P.visitors.view,
  },
  {
    id: 'notices',
    icon: '📋',
    titleKey: 'gate.daily.tile.notices',
    href: '/gate/notices',
    perm: P.visitors.view,
  },
  // 27.7 shift records and sync screens
  {
    id: 'logbook',
    icon: '📖',
    titleKey: 'gate.records.tile.logbook',
    href: '/gate/logbook',
    perm: P.visitors.view,
  },
  {
    id: 'handover',
    icon: '⇄',
    titleKey: 'gate.records.tile.handover',
    href: '/gate/handover',
    feature: 'handover',
    perm: P.visitors.view,
  },
  { id: 'sync', icon: '↻', titleKey: 'gate.records.tile.sync', href: '/gate/sync', perm: P.visitors.view },
  // 27.8 device screens: every guard (no plan feature, no permission; spec 11.2)
  {
    id: 'emergencyContacts',
    icon: '☎',
    titleKey: 'gate.device.tile.contacts',
    href: '/gate/emergency-contacts',
  },
  { id: 'settings', icon: '⚙', titleKey: 'gate.device.tile.settings', href: '/gate/settings' },
];

/** Tiles to show. `features` null = config not known yet (shown; the server decides). */
export function visibleTiles(
  defs: readonly TileDef[],
  features: ConsoleFeatures | null,
  has: (key: PermissionKey) => boolean,
): TileDef[] {
  return defs.filter(d => (!d.feature || !features || features[d.feature]) && (!d.perm || has(d.perm)));
}
