'use client';
import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/Button';
import { useT } from '@/lib/i18n';

/**
 * Shown in place of a form after a write went to the outbox (spec 25 section 11.2): the screen stays (an offline
 * navigation would end on the service worker's offline page) and says the item waits; the shell's "Waiting to send"
 * chips list it until the app is back online and sends it.
 */
export function QueuedNotice({ onAnother }: { onAnother: () => void }) {
  const { t } = useT();
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <section role="status" aria-labelledby="queued-title" className="grid gap-3" data-testid="queued-notice">
      <h2 id="queued-title" ref={ref} tabIndex={-1} className="text-[1.1rem] font-bold outline-none">
        {t('offline.waitingToSend')}
      </h2>
      <p className="text-[0.95rem]">{t('pwa.outbox.queued')}</p>
      <div>
        <Button variant="glass" onClick={onAnother}>
          {t('pwa.outbox.another')}
        </Button>
      </div>
    </section>
  );
}
