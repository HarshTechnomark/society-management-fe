'use client';
import { useLoad } from '@/hooks/useLoad';
import { billingResidentService } from '@/services/billingResident.service';
import { residentsService } from '@/services/residents.service';

export interface MyUnit {
  unitId: number;
  unitLabel: string;
}

/** The caller's flats: module 11 `/me/dues`, else module 09 `/me/portfolio`; empty when neither answers. */
export const loadMyUnits = (): Promise<MyUnit[]> =>
  billingResidentService
    .dues()
    .then(list => list.map((u): MyUnit => ({ unitId: u.unitId, unitLabel: u.unitLabel })))
    .catch((): MyUnit[] => [])
    .then(async list =>
      list.length
        ? list
        : residentsService
            .portfolio()
            .then(p => p.map((u): MyUnit => ({ unitId: u.unitId, unitLabel: u.unitLabel })))
            .catch((): MyUnit[] => []),
    );

/** The caller's flats (see `loadMyUnits`). */
export function useMyUnits() {
  const r = useLoad(loadMyUnits, 'amenity-units');
  return { units: r.data ?? [], loading: r.loading };
}
