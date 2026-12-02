'use client';
/**
 * PARKING SHELL HOOK-UP (module 19, part FE-B). The `(admin)/parking` shell of FE-A adds these two tabs to its list:
 *
 *   import { PARKING_TABS_B, ParkingTabB } from '@/components/parking/vehicles/parkingTabsB';
 *   tabs: [...slots, ...allotments, ...PARKING_TABS_B, ...]   // spec 11.1 order: after Allotments
 *   {isTabB(tab) && <ParkingTabB tab={tab} />}
 *
 * Both tabs are self-contained (permissions, plan keys, drawers and dialogs inside).
 */
import { StickersTab } from '../stickers/StickersTab';
import { VehiclesTab } from './VehiclesTab';

export type ParkingTabBKey = 'vehicles' | 'stickers';
export const PARKING_TABS_B: { key: ParkingTabBKey; label: string }[] = [
  { key: 'vehicles', label: 'Vehicles' },
  { key: 'stickers', label: 'Stickers' },
];
export const isTabB = (k: string): k is ParkingTabBKey => k === 'vehicles' || k === 'stickers';

export function ParkingTabB({ tab }: { tab: ParkingTabBKey }) {
  return tab === 'vehicles' ? <VehiclesTab /> : <StickersTab />;
}
