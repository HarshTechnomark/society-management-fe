'use client';
import { useEffect, useState } from 'react';
import { loadMyUnits } from '@/components/amenities/resident/useMyUnits';
import { meConsumptionService } from '@/services/vendors.me';

/** One check per signed-in user and society while the app is open. */
const cache = new Map<string, Promise<boolean>>();

/** Test hook: forget the checks. */
export const resetWaterUsageCheck = () => cache.clear();

/**
 * Spec 11 S14: Water usage is hidden when the resident's flat has no billable water meter. True when at least one
 * of the caller's flats has one; also true when it cannot be told (no flats answered, or an error), so the link
 * never disappears by mistake.
 */
export function hasWaterMeter(): Promise<boolean> {
  return loadMyUnits().then(async units => {
    if (!units.length) return true;
    const checks = await Promise.all(
      units.map(u =>
        meConsumptionService
          .get({ unitId: u.unitId, meterType: 'WATER', months: 1 })
          .then(c => c.hasBillableMeter)
          .catch(() => true),
      ),
    );
    return checks.some(Boolean);
  });
}

/** False once the check says none of the caller's flats has a billable water meter; `wanted` false skips it. */
export function useWaterUsageShown(key: string | null, wanted: boolean): boolean {
  const [shown, setShown] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (!wanted || !key) return;
    let live = true;
    let p = cache.get(key);
    if (!p) {
      p = hasWaterMeter().catch(() => true);
      cache.set(key, p);
    }
    void p.then(v => {
      if (live) setShown(s => (s[key] === v ? s : { ...s, [key]: v }));
    });
    return () => {
      live = false;
    };
  }, [key, wanted]);
  return !key || shown[key] !== false;
}
