/**
 * The persistent banners under the status strip, in the spec 27 11.1 order: Emergency (red, rendered by
 * `GateEmergencyBanner` in the first slot), Revoked or Not paired (red), Cache expired, Oldest event age (amber or
 * red), Clock wrong (amber), Update available (blue); then battery (BR-27-12). Pure.
 */
import type { MessageKey } from '@/lib/i18n';
import { storageWarning } from './behaviour/power';
import { clockBanner } from './clock';
import type { EngineState } from './engine.types';
import { hoursLeft } from './state';
import type { SessionPhase } from './sessionState';

export type BannerTone = 'red' | 'amber' | 'blue';
export interface Banner {
  id: 'device' | 'cache' | 'age' | 'storage' | 'clock' | 'update' | 'battery';
  tone: BannerTone;
  key: MessageKey;
  values?: Record<string, number>;
}

export interface BannerInput {
  phase: SessionPhase;
  engine: Pick<EngineState, 'cache' | 'ageLevel' | 'oldestAgeMs' | 'clock'>;
  updateAvailable: boolean;
  battery: { level: number; charging: boolean } | null;
  /** 27.8 (BR-27-32): outbox / media quota and free space. */
  storage?: EngineState['storage'];
}

const STORAGE_KEY = {
  FULL: 'gate.device.banner.storageFull',
  NEAR_FULL: 'gate.device.banner.storageNear',
  LOW_DISK: 'gate.device.banner.lowDisk',
} as const;

export function bannersFor(i: BannerInput): Banner[] {
  const out: Banner[] = [];
  if (i.phase === 'REVOKED') out.push({ id: 'device', tone: 'red', key: 'gate.banner.revoked' });
  else if (i.phase === 'UNPAIRED' || i.engine.cache.state === 'LOCKED')
    out.push({ id: 'device', tone: 'red', key: 'gate.banner.notPaired' });

  // a revoke wipes the data on purpose: the "deleted after 7 days offline" text would be wrong there
  if (i.phase === 'REVOKED') {
    /* no cache banner */
  } else if (i.engine.cache.state === 'EXPIRED')
    out.push({ id: 'cache', tone: 'red', key: 'gate.banner.cacheExpired' });
  else if (i.engine.cache.state === 'WIPED')
    out.push({ id: 'cache', tone: 'red', key: 'gate.banner.cacheWiped' });

  if (i.engine.ageLevel === 'RED' && i.engine.oldestAgeMs !== null)
    out.push({
      id: 'age',
      tone: 'red',
      key: 'gate.banner.ageRed',
      values: { hours: hoursLeft(i.engine.oldestAgeMs) },
    });
  else if (i.engine.ageLevel === 'AMBER') out.push({ id: 'age', tone: 'amber', key: 'gate.banner.ageAmber' });

  const storage = i.storage ? storageWarning(i.storage) : null;
  if (storage)
    out.push({ id: 'storage', tone: storage === 'FULL' ? 'red' : 'amber', key: STORAGE_KEY[storage] });

  const clock = clockBanner(i.engine.clock.trust, i.engine.clock.offsetMs);
  if (clock.show)
    out.push({ id: 'clock', tone: 'amber', key: 'gate.banner.clock', values: { minutes: clock.minutes } });

  if (i.updateAvailable) out.push({ id: 'update', tone: 'blue', key: 'gate.banner.update' });

  if (i.battery && !i.battery.charging) {
    const level = Math.round(i.battery.level * 100);
    if (level < 10)
      out.push({ id: 'battery', tone: 'red', key: 'gate.banner.batteryCritical', values: { level } });
    else if (level < 20)
      out.push({ id: 'battery', tone: 'amber', key: 'gate.banner.batteryLow', values: { level } });
  }
  return out;
}
