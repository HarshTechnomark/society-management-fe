'use client';
import { useMyUnits } from '@/components/amenities/resident/useMyUnits';
import { useLoad } from '@/hooks/useLoad';
import { useMe } from '@/lib/auth';
import { meParkingViolationsService as me } from '@/services/parking.violations';

export interface MyFlat {
  unitId: number;
  unitLabel: string;
  /** `slotId` is null on an older API that sent only the code. */
  slots: { slotId: number | null; slotCode: string }[];
}

/** The caller's flats: `/me/parking` (with slot ids and codes), else module 11 / 09 flats without slots. */
export function useMyFlats(): { flats: MyFlat[]; loading: boolean } {
  const parking = useLoad(() => me.myFlats().catch(() => [] as MyFlat[]), 'parking-my-flats');
  const fallback = useMyUnits();
  const list = parking.data ?? [];
  if (list.length) return { flats: list, loading: false };
  return {
    flats: fallback.units.map(u => ({ ...u, slots: [] })),
    loading: parking.loading || fallback.loading,
  };
}

/** True while the active society is SUSPENDED (module 05): residents may then send only "Blocking my car". */
export function useSuspended(): boolean {
  const { me: who } = useMe(false);
  if (!who) return false;
  const m = who.memberships.find(x => x.societyId === who.activeSocietyId);
  return m?.societyStatus === 'SUSPENDED';
}
