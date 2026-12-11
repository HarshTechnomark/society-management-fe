/** The six tabs of the resident app (spec 25 section 11.1) and which tab a path belongs to. */
import type { MessageKey } from '@/lib/i18n';
import { RESIDENT_PREFIX, residentHref } from '@/lib/resident/routes';
import type { TabKey } from '@/types/resident';

export interface TabDef {
  key: TabKey;
  /** Path inside the app; the link is `residentHref(path)`. */
  path: string;
  href: string;
  labelKey: MessageKey;
}

const def = (key: TabKey, path: string, labelKey: MessageKey): TabDef => ({
  key,
  path,
  href: residentHref(path),
  labelKey,
});

export const TABS: Record<TabKey, TabDef> = {
  HOME: def('HOME', '/', 'tab.home'),
  PAY: def('PAY', '/pay', 'tab.pay'),
  VISITORS: def('VISITORS', '/visitors', 'tab.visitors'),
  HELP: def('HELP', '/help', 'tab.help'),
  COMMUNITY: def('COMMUNITY', '/community', 'tab.community'),
  PROFILE: def('PROFILE', '/profile', 'tab.profile'),
};

/**
 * The path inside the app for the browser path: `/resident/pay/x` on the single sign-in address and localhost, `/pay/x`
 * on my.societyapp.in (the proxy rewrites, the address bar keeps the short form).
 */
export function innerPath(pathname: string | null | undefined): string {
  const p = pathname || '/';
  if (p === RESIDENT_PREFIX) return '/';
  return p.startsWith(RESIDENT_PREFIX + '/') ? p.slice(RESIDENT_PREFIX.length) : p;
}

/** Tab of a path (11.1 "Route prefix"); `/search`, `/inbox`, `/emergency/*` and `/q/*` are part of Home. */
export function tabOf(pathname: string | null | undefined): TabKey {
  const seg = innerPath(pathname).split('/')[1] ?? '';
  switch (seg) {
    case 'pay':
      return 'PAY';
    case 'visitors':
      return 'VISITORS';
    case 'help':
      return 'HELP';
    case 'community':
      return 'COMMUNITY';
    case 'profile':
    case 'join':
      return 'PROFILE';
    default:
      return 'HOME';
  }
}

/** Tabs whose screens are per flat (BR-25-10): they remount when the active flat changes. */
export const PER_FLAT_TABS: TabKey[] = ['HOME', 'PAY', 'VISITORS', 'HELP'];
