import { describe, expect, it } from 'vitest';
import {
  connectivityOf,
  ConnectivityService,
  initialNet,
  onBlocked,
  onFailure,
  onOnlineHint,
  onSuccess,
  onUnblocked,
  syncDot,
} from './connectivity';

const S = 1000;

describe('connectivity state machine (BR-27-34, 6.2)', () => {
  const base = onSuccess(initialNet(), 0, 200);
  it('ONLINE within 90 s of a success, DEGRADED up to 5 min or when slow, then OFFLINE', () => {
    expect(connectivityOf(base, 89 * S)).toBe('ONLINE');
    expect(connectivityOf(base, 90 * S)).toBe('DEGRADED');
    expect(connectivityOf(base, 299 * S)).toBe('DEGRADED');
    expect(connectivityOf(base, 300 * S)).toBe('OFFLINE');
    expect(connectivityOf(onSuccess(initialNet(), 0, 4_001), 1)).toBe('DEGRADED');
  });

  it('OFFLINE after three failures or when the browser says offline, and before any success', () => {
    expect(connectivityOf(initialNet(), 0)).toBe('OFFLINE');
    const two = onFailure(onFailure(base));
    expect(connectivityOf(two, S)).toBe('ONLINE');
    expect(connectivityOf(onFailure(two), S)).toBe('OFFLINE');
    expect(connectivityOf(onOnlineHint(base, false), S)).toBe('OFFLINE');
    expect(connectivityOf(onSuccess(onFailure(onFailure(onFailure(base))), 10 * S, 100), 11 * S)).toBe(
      'ONLINE',
    );
  });

  it('BLOCKED wins until unblocked, then OFFLINE until the next probe', () => {
    const b = onBlocked(base, 'REVOKED');
    expect(connectivityOf(b, S)).toBe('BLOCKED');
    expect(connectivityOf(onUnblocked(b), S)).toBe('OFFLINE');
  });

  it('the sync dot: grey blocked, red failed, amber waiting, green synced', () => {
    expect(syncDot('BLOCKED', { queued: 0, failed: 3 })).toBe('grey');
    expect(syncDot('ONLINE', { queued: 2, failed: 1 })).toBe('red');
    expect(syncDot('OFFLINE', { queued: 2, failed: 0 })).toBe('amber');
    expect(syncDot('OFFLINE', { queued: 0, failed: 0 })).toBe('green');
  });

  it('the service notifies only when the state changes', () => {
    let t = 0;
    const svc = new ConnectivityService(() => t);
    let n = 0;
    svc.subscribe(() => n++);
    svc.success(100);
    svc.success(100);
    expect(svc.get()).toBe('ONLINE');
    t = 100 * S;
    svc.tick();
    expect(svc.get()).toBe('DEGRADED');
    svc.block('SESSION');
    expect(svc.get()).toBe('BLOCKED');
    expect(svc.getFacts().blocked).toBe('SESSION');
    expect(n).toBe(3);
  });
});
