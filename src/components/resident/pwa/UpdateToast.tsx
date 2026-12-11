'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useT } from '@/lib/i18n';
import { applyUpdate, useUpdateState } from '@/lib/resident/pwa/swClient';

/**
 * "A new version is ready. Update" (spec 25 section 11.2). A waiting service worker can be postponed with Later;
 * `app-config.client.reloadRequired` (spec 14) cannot: the toast stays until the resident updates.
 */
export function UpdateToast() {
  const { t } = useT();
  const { waiting, required } = useUpdateState();
  const [later, setLater] = useState(false);
  if (!required && (!waiting || later)) return null;
  return (
    <div
      role={required ? 'alertdialog' : 'status'}
      aria-live={required ? 'assertive' : 'polite'}
      aria-labelledby="pwa-update-text"
      className="glass fixed inset-x-3 bottom-[calc(88px+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-[520px] flex-wrap items-center gap-3 p-3 shadow-[0_8px_30px_rgba(20,35,44,0.2)] min-[1001px]:bottom-6"
    >
      <p id="pwa-update-text" className="min-w-0 flex-1 text-[0.9rem] font-semibold">
        {t(required ? 'pwa.update.required' : 'pwa.update.text')}
      </p>
      {!required && (
        <Button variant="ghost" className="min-h-[44px]" onClick={() => setLater(true)}>
          {t('pwa.update.later')}
        </Button>
      )}
      <Button className="min-h-[44px]" onClick={applyUpdate}>
        {t('pwa.update.button')}
      </Button>
    </div>
  );
}
