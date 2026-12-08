import { afterEach, describe, expect, it, vi } from 'vitest';
import { entitlementsStore, loadEntitlements } from '@/lib/entitlements';
import { subscriptionsService } from '@/services/subscriptions.service';

describe('loadEntitlements', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    entitlementsStore.set(null);
  });

  it('bypasses the browser cache only on a forced reload (schedule meter after create/delete)', async () => {
    const spy = vi
      .spyOn(subscriptionsService, 'entitlements')
      .mockResolvedValue({ features: [], limits: {} } as never);
    await loadEntitlements();
    expect(spy).toHaveBeenLastCalledWith({ activity: false, fresh: false });
    await loadEntitlements(true);
    expect(spy).toHaveBeenLastCalledWith({ activity: false, fresh: true });
  });
});
