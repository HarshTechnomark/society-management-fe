'use client';
/** Flats from the engine cache (bootstrap `units`); re-read after every bootstrap. */
import { useEffect, useState } from 'react';
import { useGateEngine } from '@/lib/gate/GateProvider';
import type { BootstrapUnit } from '@/types/gate';

export function useUnits(): { units: BootstrapUnit[]; loading: boolean } {
  const engine = useGateEngine();
  const [units, setUnits] = useState<BootstrapUnit[] | null>(null);
  useEffect(() => {
    let live = true;
    const load = async () => {
      const list = await engine
        .getCache()
        .units()
        .catch(() => []);
      if (live) setUnits(list);
    };
    void load();
    const off = engine.on('cacheUpdated', () => void load());
    return () => {
      live = false;
      off();
    };
  }, [engine]);
  return { units: units ?? [], loading: units === null };
}
