'use client';
import { lazy, Suspense, useEffect, useState } from 'react';
import { type ApiError, configureApiClient } from '@/lib/apiClient';
import { getMe } from '@/lib/auth';
import { PERMISSIONS } from '@/constants/permissions';
import { hasPermission } from '@/hooks/usePermission';
import { describePlanLock, type PlanLock } from './planLock';

// the dialog is a lazy chunk: most first screens never see a 402 (spec 27 BR-27-64 for the guard console)
const PaymentRequiredModal = lazy(() =>
  import('./PaymentRequiredModal').then(m => ({ default: m.PaymentRequiredModal })),
);

/**
 * The global 402 handler (spec 11.4). The API client reports every 402; this shows "Not in your plan" with
 * **See plans** to holders of `settings.subscription.view`, and "Not available in your plan" to everyone else.
 * Residents and guards never see an upgrade prompt.
 */
export function PaymentRequiredPrompt() {
  const [hit, setHit] = useState<{ lock: PlanLock; upgrade: boolean } | null>(null);
  useEffect(() => {
    configureApiClient({
      paymentRequired: (e: ApiError) => {
        const me = getMe();
        const upgrade =
          !!me &&
          me.session.clientApp === 'ADMIN' &&
          hasPermission(me, PERMISSIONS.settings.subscription.view);
        const lock = describePlanLock(e, upgrade);
        if (lock) setHit({ lock, upgrade });
      },
    });
    return () => configureApiClient({ paymentRequired: null });
  }, []);
  if (!hit) return null;
  return (
    <Suspense fallback={null}>
      <PaymentRequiredModal lock={hit.lock} upgrade={hit.upgrade} onClose={() => setHit(null)} />
    </Suspense>
  );
}
