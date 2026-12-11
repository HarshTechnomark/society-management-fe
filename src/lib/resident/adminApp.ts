/**
 * Where a resident who is also a committee member opens the admin app (module 25 Home committee card `adminAppUrl`).
 * The resident inbox uses it for bell items whose link belongs to the admin app (`item.app === 'ADMIN'`): the link is
 * mapped with `adminLink()` and opened on that origin. Without one (not a committee member) the item stays open.
 */
import { residentService } from '@/services/resident.service';
import type { HomeData } from '@/types/resident';
import { onResidentScopeReset } from './units';

let known: string | null | undefined;
onResidentScopeReset(() => {
  known = undefined;
});

/** Remembers the committee card's `adminAppUrl` of a Home answer (null when the card is hidden or empty). */
export function rememberAdminAppUrl(home: HomeData | null) {
  const c = home?.cards.committee;
  if (!c) return;
  known = c.status === 'OK' || c.status === 'EMPTY' ? c.adminAppUrl : null;
}

/** The admin app address, asking Home for the committee card once when it is not known yet. */
export async function adminAppUrl(): Promise<string | null> {
  if (known !== undefined) return known;
  try {
    const home = await residentService.home({ cards: ['committee'] }, { activity: false });
    rememberAdminAppUrl(home);
  } catch {
    /* no Home answer: treat as "no admin app" for this tap */
    return null;
  }
  return known ?? null;
}

/** Full admin address for an admin path (`/admin/approvals?open=7`) on the origin of `base`. */
export function adminHref(base: string, path: string): string | null {
  try {
    const origin = new URL(base).origin;
    return new URL(path, origin).toString();
  } catch {
    return null;
  }
}

/** Tests only. */
export const resetAdminAppUrl = () => {
  known = undefined;
};
