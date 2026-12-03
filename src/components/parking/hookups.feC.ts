/**
 * MERGE HOOK-UPS (module 19 FE-C → FE-A shell and FE-D resident menu). Wired in: `ParkingScreen` renders the
 * admin tabs, `MyParkingScreen` links the resident pages; the gate links wait for the module 27 guard menu.
 *
 * - FE-A `(admin)/parking` tabs: add `PARKING_ADMIN_TABS_C` after Stickers (Violations) and after Waitlist
 *   (Guest parking), spec 11.1 order: Slots, Allotments, Vehicles, Stickers, Violations, Waitlist, Guest parking,
 *   Settings. Each component gates itself (permission + plan), so the shell can render it as-is.
 * - FE-D resident "Parking" menu / My parking page: link `PARKING_RESIDENT_LINKS_C`.
 * - Guard console (module 27 builds the menu): `PARKING_GATE_LINKS_C`.
 */
import type { ComponentType } from 'react';
import { PERMISSIONS, type PermissionKey } from '@/constants/permissions';
import { GuestParkingTab } from './guest/GuestParkingTab';
import { GUEST_FEATURE } from './guest/format';
import { FEATURE } from './violations/format';
import { ViolationsTab } from './violations/ViolationsTab';

export interface ParkingTabEntry {
  key: 'violations' | 'guest';
  label: string;
  /** Show the tab to holders of this key (the component checks again). */
  permission: PermissionKey;
  /** Plan key (readable after a downgrade). */
  feature: string;
  Component: ComponentType;
}

export const PARKING_ADMIN_TABS_C: ParkingTabEntry[] = [
  {
    key: 'violations',
    label: 'Violations',
    permission: PERMISSIONS.parking.violations.view,
    feature: FEATURE.fines,
    Component: ViolationsTab,
  },
  {
    key: 'guest',
    label: 'Guest parking',
    permission: PERMISSIONS.parking.slots.view,
    feature: GUEST_FEATURE.visitorParking,
    Component: GuestParkingTab,
  },
];

export interface ParkingLink {
  href: string;
  label: string;
  permission: PermissionKey;
  feature: string;
}

export const PARKING_RESIDENT_LINKS_C: ParkingLink[] = [
  {
    href: '/resident/parking/guests',
    label: 'Book guest parking',
    permission: PERMISSIONS.resident.visitors.view,
    feature: GUEST_FEATURE.preBooking,
  },
  {
    href: '/resident/parking/report',
    label: 'Report parking problem',
    permission: PERMISSIONS.resident.helpdesk.view,
    feature: FEATURE.residentViolations,
  },
  {
    href: '/resident/parking/against',
    label: 'Against my flat',
    permission: PERMISSIONS.resident.helpdesk.view,
    feature: FEATURE.residentViolations,
  },
];

export const PARKING_GATE_LINKS_C: ParkingLink[] = [
  {
    href: '/gate/parking/guests',
    label: 'Guest parking',
    permission: PERMISSIONS.gate.visitors.view,
    feature: GUEST_FEATURE.visitorParking,
  },
  {
    href: '/gate/parking/violations',
    label: 'Report violation',
    permission: PERMISSIONS.gate.vehicles.create,
    feature: FEATURE.fines,
  },
];
