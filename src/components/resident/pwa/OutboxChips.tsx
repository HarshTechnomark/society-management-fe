'use client';
import { Chip } from '@/components/ui/Chip';
import { useT } from '@/lib/i18n';
import { removeOutboxEntry, useOutbox, type OutboxKind } from '@/lib/resident/pwa/outbox';

/**
 * "Waiting to send" (spec 25 section 11.2): complaints, building issues and read marks made offline. Each entry can be
 * deleted; one the server refused shows "Not sent" with its reason code.
 */
export function OutboxChips({ kinds }: { kinds?: OutboxKind[] }) {
  const { t } = useT();
  const all = useOutbox();
  const items = all.filter(e => e.kind !== 'MARK_READ' && (!kinds || kinds.includes(e.kind)));
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="outbox-title" className="glass my-3 p-4">
      <h2 id="outbox-title" className="text-[1rem] font-bold">
        {t('pwa.outbox.title')}
      </h2>
      <p className="mb-2 text-[0.85rem] text-muted">{t('pwa.outbox.text', { count: items.length })}</p>
      <ul className="flex flex-col gap-1.5">
        {items.map(e => (
          <li key={e.id} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-[0.9rem] font-semibold">{e.label}</span>
            {e.status === 'FAILED' ? (
              <Chip tone="bad">
                {t('pwa.outbox.failed')}
                {e.error ? ` · ${e.error}` : ''}
              </Chip>
            ) : (
              <Chip tone="warn">{t('offline.waitingToSend')}</Chip>
            )}
            <button
              type="button"
              aria-label={t('pwa.outbox.delete', { label: e.label })}
              onClick={() => void removeOutboxEntry(e.id)}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-black/5"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
              </svg>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
