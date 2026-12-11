'use client';
import { NotificationsScreen } from '@/components/notifications/NotificationsScreen';
import { notificationsService } from '@/services/notifications.service';
import { sendOrQueue } from '@/lib/resident/pwa/outbox';
import { useDeepLinkRouter } from '@/lib/resident/useDeepLinkRouter';
import { adminLink } from '@/components/notifications/format';
import { adminAppUrl, adminHref } from '@/lib/resident/adminApp';
import type { InboxScope, NotificationItem } from '@/types/notifications';

/** Marks a row read now, or keeps it in the outbox while offline (spec 25 section 11.2, BR-25-20 optimistic read). */
export const markReadOrQueue = (id: number, scope: InboxScope) =>
  sendOrQueue({ kind: 'MARK_READ', path: `/notifications/${id}/read`, body: {}, label: `#${id}` }, () =>
    notificationsService.markRead(id, scope),
  );

/**
 * Inbox `/inbox` (spec 25 section 11.5): the module 16 list; a tap opens the row through the deep link router, which
 * switches society and flat from `?s=` / `?u=` first (11.14), and marking read waits in the outbox when offline.
 */
export function ResidentInbox() {
  const open = useDeepLinkRouter();
  return (
    <NotificationsScreen
      app="RESIDENT"
      onOpenLink={link => void open(link)}
      onOtherApp={item => void openInOtherApp(item)}
      markRead={markReadOrQueue}
    />
  );
}

/**
 * A bell item of the admin, gate or work app (`item.app`): never read as a resident path. An admin link opens the admin
 * app (committee card `adminAppUrl` + `adminLink`) when the person has one; otherwise the person stays on the item.
 */
export async function openInOtherApp(item: NotificationItem): Promise<boolean> {
  if (item.app !== 'ADMIN' || !item.deepLink) return false;
  const path = adminLink(item.deepLink);
  const base = path ? await adminAppUrl() : null;
  const href = base && path ? adminHref(base, path) : null;
  if (!href) return false;
  window.location.assign(href);
  return true;
}
