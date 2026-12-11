/** Per-screen offline behaviour (spec 25 sections 11.5 to 11.10). */
import { describe, expect, it } from 'vitest';
import { offlineModeFor, writesWorkOffline } from './offline';

describe('offline behaviour per screen', () => {
  it.each([
    ['/resident', 'CACHED'],
    ['/resident/pay', 'CACHED'],
    ['/resident/pay/checkout', 'NEEDS_INTERNET'],
    ['/pay/offline', 'DRAFT'],
    ['/resident/visitors/passes/new', 'DRAFT'],
    ['/resident/visitors/passes/12', 'PASS_QR'],
    ['/resident/community/bookings/4', 'PASS_QR'],
    ['/resident/help/new', 'OUTBOX'],
    ['/resident/help/issues/new', 'OUTBOX'],
    ['/resident/inbox', 'OUTBOX'],
    ['/resident/help/sos', 'NEEDS_INTERNET'],
    ['/resident/search?q=x', 'NEEDS_INTERNET'],
    ['/resident/community/directory', 'NEEDS_INTERNET'],
    ['/resident/profile/documents', 'NOT_CACHED'],
    ['/resident/profile/security/', 'NOT_CACHED'],
    ['/resident/profile/language', 'LOCAL'],
    ['/resident/profile/install', 'WORKS'],
    ['/resident/community/notices/3', 'CACHED'],
  ])('%s → %s', (path, mode) => {
    expect(offlineModeFor(path)).toBe(mode);
  });

  it('lets only outbox and local screens write offline', () => {
    expect(writesWorkOffline('OUTBOX')).toBe(true);
    expect(writesWorkOffline('LOCAL')).toBe(true);
    expect(writesWorkOffline('CACHED')).toBe(false);
  });
});
