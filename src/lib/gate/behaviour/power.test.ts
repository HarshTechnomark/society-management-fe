import { describe, expect, it } from 'vitest';
import { bannersFor } from '../banners';
import { initialEngineState } from '../state';
import { batteryLevel, formatBytes, motionState, readStorageUse, storageWarning } from './power';

describe('battery rules (BR-27-12)', () => {
  it('LOW below 20 %, CRITICAL below 10 %, never while charging; unknown without the API', () => {
    expect(batteryLevel(null)).toBe('UNKNOWN');
    expect(batteryLevel({ level: 0.5, charging: false })).toBe('OK');
    expect(batteryLevel({ level: 0.2, charging: false })).toBe('OK');
    expect(batteryLevel({ level: 0.19, charging: false })).toBe('LOW');
    expect(batteryLevel({ level: 0.09, charging: false })).toBe('CRITICAL');
    expect(batteryLevel({ level: 0.05, charging: true })).toBe('CHARGING');
  });

  it('animations go off with the system setting or a critical battery (BR-27-56)', () => {
    expect(motionState(false, null)).toBe('ON');
    expect(motionState(true, { level: 0.9, charging: true })).toBe('SYSTEM');
    expect(motionState(false, { level: 0.05, charging: false })).toBe('BATTERY');
    expect(motionState(false, { level: 0.05, charging: true })).toBe('ON');
  });
});

describe('storage (BR-27-32)', () => {
  it('full at 100 %, near full at 80 %, low disk below 50 MB free', () => {
    expect(storageWarning({ outboxPct: 100, mediaPct: 0, lowDisk: false })).toBe('FULL');
    expect(storageWarning({ outboxPct: 10, mediaPct: 85, lowDisk: true })).toBe('NEAR_FULL');
    expect(storageWarning({ outboxPct: 10, mediaPct: 20, lowDisk: true })).toBe('LOW_DISK');
    expect(storageWarning({ outboxPct: 79, mediaPct: 0, lowDisk: false })).toBeNull();
  });

  it('the banner stack shows the storage banner (red when full)', () => {
    const engine = initialEngineState();
    const input = { phase: 'UNLOCKED' as const, engine, updateAvailable: false, battery: null };
    expect(bannersFor(input).find(b => b.id === 'storage')).toBeUndefined();
    expect(
      bannersFor({ ...input, storage: { outboxPct: 100, mediaPct: 0, lowDisk: false } }).find(
        b => b.id === 'storage',
      ),
    ).toMatchObject({ tone: 'red', key: 'gate.device.banner.storageFull' });
    expect(
      bannersFor({ ...input, storage: { outboxPct: 0, mediaPct: 0, lowDisk: true } }).find(
        b => b.id === 'storage',
      ),
    ).toMatchObject({ tone: 'amber', key: 'gate.device.banner.lowDisk' });
  });

  it('reads the browser estimate and the persisted flag; null without the API', async () => {
    expect(await readStorageUse(undefined)).toBeNull();
    expect(
      await readStorageUse({
        estimate: async () => ({ usage: 5 * 1024 * 1024, quota: 1024 * 1024 * 1024 }),
        persisted: async () => true,
      }),
    ).toEqual({ usageBytes: 5 * 1024 * 1024, quotaBytes: 1024 * 1024 * 1024, persisted: true });
    expect(
      await readStorageUse({
        estimate: async () => {
          throw new Error('blocked');
        },
      }),
    ).toBeNull();
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(5.25 * 1024 * 1024)).toBe('5.3 MB');
    expect(formatBytes(2 * 1024 * 1024 * 1024)).toBe('2.0 GB');
  });
});
