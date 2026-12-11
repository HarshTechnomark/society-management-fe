'use client';
import { useRouter } from 'next/navigation';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { notificationsService } from '@/services/notifications.service';
import type { InboxScope, NotificationApp, NotificationItem } from '@/types/notifications';
import { TONE_DOT, ago, linkFor } from './format';

/** The inbox rows: tone dot, title, text, time. A click marks the item read and opens its deep link. */
export function InboxList({
  app,
  scope = 'society',
  items,
  loading,
  error,
  onRetry,
  onRead,
  onNavigate,
  onOpenLink,
  onOtherApp,
  markRead = (id, sc) => notificationsService.markRead(id, sc),
}: {
  app: NotificationApp;
  scope?: InboxScope;
  items: NotificationItem[];
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  onRead: (id: number) => void;
  onNavigate?: () => void;
  /**
   * Opens the row's raw `deepLink` instead of a plain navigation: the resident app passes its deep link router, which
   * switches society and flat from `?s=` / `?u=` first (module 25 spec 11.14).
   */
  onOpenLink?: (deepLink: string) => void;
  /**
   * A row whose link belongs to another app (`item.app` not null). When given, such rows go here and are never read as
   * links of this app (the resident app opens the admin app or keeps the person on the row).
   */
  onOtherApp?: (item: NotificationItem) => void;
  /** Marks a row read; the resident app queues it in the outbox when offline (module 25 spec 11.2). */
  markRead?: (id: number, scope: InboxScope) => Promise<unknown>;
}) {
  const router = useRouter();
  if (error != null)
    return (
      <ErrorState
        error={error}
        action={
          <Button size="sm" onClick={onRetry}>
            Try again
          </Button>
        }
      />
    );
  if (loading)
    return (
      <div aria-busy="true" aria-label="Loading">
        {[0, 1, 2].map(i => (
          <div key={i} className="skeleton mb-2 h-16 w-full" data-testid="skeleton-row" />
        ))}
      </div>
    );
  if (items.length === 0) return <EmptyState title="All caught up" text="New alerts will show up here." />;
  const open = (n: NotificationItem) => {
    if (!n.readAt) {
      void markRead(n.id, scope).then(
        () => onRead(n.id),
        () => undefined,
      );
    }
    if (onOtherApp && n.app) {
      onOtherApp(n);
      return;
    }
    if (onOpenLink && n.deepLink && linkFor(app, n.deepLink)) {
      onNavigate?.();
      onOpenLink(n.deepLink);
      return;
    }
    const link = linkFor(app, n.deepLink);
    if (link) {
      onNavigate?.();
      router.push(link);
    }
  };
  return (
    <ul aria-label="Notifications" className="grid gap-1.5">
      {items.map(n => (
        <li key={n.id}>
          <button
            type="button"
            onClick={() => open(n)}
            className={cx(
              'flex w-full items-start gap-3 rounded-2xl p-3 text-left hover:bg-white/80',
              n.readAt ? 'bg-white/30' : 'bg-white/70',
            )}
          >
            <span
              aria-hidden="true"
              className={cx('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full', TONE_DOT[n.tone])}
            />
            <span className="min-w-0 flex-1">
              <span className={cx('block text-[14px]', n.readAt ? 'font-medium' : 'font-bold')}>
                {n.title}
                {!n.readAt && <span className="sr-only"> (unread)</span>}
              </span>
              {n.body && <span className="block text-[13px] text-muted">{n.body}</span>}
              <span className="block text-[12px] text-faint">{ago(n.createdAt)}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
