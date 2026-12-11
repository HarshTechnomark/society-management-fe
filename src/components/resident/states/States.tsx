'use client';
/**
 * Standard states of the resident app (spec 25 section 11.13), shared by every screen and card. Copy comes from the
 * `states.*`, `errors.*` and `offline.*` keys so it follows the UI language.
 */
import Link from 'next/link';
import { useId, useState, type ReactNode } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { ApiError } from '@/lib/apiClient';
import { useT } from '@/lib/i18n';
import { timeFormat } from '@/lib/i18n/time';
import { RESIDENT_PREFIX } from '@/lib/resident/routes';
import { errorText } from './errorKey';

/** Loading: a skeleton shaped like the content (no full-page spinner except on boot). */
export function Skeleton({
  lines = 3,
  card = false,
  className,
}: {
  lines?: number;
  card?: boolean;
  className?: string;
}) {
  const { t } = useT();
  return (
    <div
      role="status"
      aria-busy="true"
      className={cx(card && 'glass p-5', 'flex flex-col gap-2.5', className)}
    >
      <span className="sr-only">{t('states.loading')}</span>
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="skeleton h-4" style={{ width: `${i === 0 ? 55 : 90 - ((i * 13) % 35)}%` }} />
      ))}
    </div>
  );
}

/** Empty: icon, one line, one primary action. */
export function Empty({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return <EmptyState title={title} text={text} action={action} />;
}

/**
 * Page error: the message (by code), the `requestId` in small text, Retry and "Go to Home". A 404 shows "This item is no
 * longer available" with a way back instead of Retry; a 409 STALE_VERSION offers Reload.
 */
export function PageError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useT();
  const requestId = error instanceof ApiError ? error.requestId : undefined;
  const gone = error instanceof ApiError && error.status === 404;
  return (
    <div role="alert" className="flex flex-col items-center gap-1.5 px-4 py-10 text-center">
      <h2 className="text-[17px] font-bold">{gone ? t('errors.NOT_FOUND') : t('states.errorTitle')}</h2>
      {!gone && <p className="max-w-sm text-[14px] text-muted">{errorText(error)}</p>}
      {requestId && <p className="text-[12px] text-muted">{t('states.reference', { id: requestId })}</p>}
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {onRetry && !gone && (
          <Button size="sm" onClick={onRetry}>
            {error instanceof ApiError && error.code === 'STALE_VERSION'
              ? t('states.reload')
              : t('states.retry')}
          </Button>
        )}
        <Link
          href={RESIDENT_PREFIX}
          className="inline-flex min-h-[36px] items-center px-3 text-[14px] font-semibold underline"
        >
          {t('states.goHome')}
        </Link>
      </div>
    </div>
  );
}

/** Card error (BR-25-3): the card shows the message and Retry; the other cards stay. */
export function CardError({
  error,
  onRetry,
  title,
}: {
  error?: unknown;
  onRetry: () => void;
  title?: string;
}) {
  const { t } = useT();
  const id = useId();
  const alert = (
    <div role="alert" className="flex items-center gap-3">
      <p className="min-w-0 flex-1 text-[14px] text-muted">
        {error ? errorText(error) : t('errors.INTERNAL')}
      </p>
      <Button size="sm" variant="glass" onClick={onRetry}>
        {t('states.retry')}
      </Button>
    </div>
  );
  // a card that failed is still a region with its title as heading, like the cards that loaded (11.16)
  if (!title) return <div className="glass p-4">{alert}</div>;
  return (
    <section aria-labelledby={id} className="glass p-4">
      <h2 id={id} className="mb-1 text-[14.5px] font-bold">
        {title}
      </h2>
      {alert}
    </section>
  );
}

/** "Needs internet" next to an action that cannot work offline (never silent, 11.13). */
export function NeedsInternet({ className }: { className?: string }) {
  const { t } = useT();
  return (
    <span className={cx('text-[13px] font-semibold text-warn', className)}>{t('offline.needsInternet')}</span>
  );
}

/** "Last updated hh:mm" for cached data, amber "May be out of date" once older than its TTL. */
export function LastUpdated({
  at,
  ttlMs,
  now,
}: {
  at: string | number | null;
  ttlMs?: number;
  now?: number;
}) {
  const { t, locale } = useT();
  const [mountedAt] = useState(() => Date.now());
  if (at === null) return null;
  const when = new Date(at);
  const time = timeFormat(locale, { hour: 'numeric', minute: '2-digit', hour12: true }).format(when);
  const stale = ttlMs !== undefined && (now ?? mountedAt) - when.getTime() > ttlMs;
  return (
    <p className="text-[12.5px] text-muted">
      {t('offline.lastUpdated', { time })}
      {stale && <span className="ml-2 font-semibold text-warn">{t('offline.stale')}</span>}
    </p>
  );
}
