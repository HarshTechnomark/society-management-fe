'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, type ReactNode } from 'react';
import { AMENITY_FEATURE } from '@/components/amenities/resident/AmenityPlanGate';
import { PARKING_ME_FEATURE } from '@/components/parking/me/ParkingPlanGate';
import { STAFF_FEATURE } from '@/components/staff/format';
import { DOCUMENTS_FEATURE } from '@/components/documents/keys';
import { GOVERNANCE_FEATURE } from '@/components/governance/keys';
import { VENDORS_FEATURE } from '@/components/vendors/keys';
import { useWaterUsageShown } from '@/components/vendors/me/waterUsageNav';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { SwitchAppButton } from '@/components/auth/SwitchAppButton';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { PERMISSIONS, type PermissionKey } from '@/constants/permissions';
import { hasPermission } from '@/hooks/usePermission';
import { signOut, useMe } from '@/lib/auth';
import { entitlementsStore, useEntitlements } from '@/lib/entitlements';
import type { Me } from '@/types/auth';

const RES = PERMISSIONS.resident;
interface Item {
  href: string;
  label: string;
  /** Any one of these keys shows the link; empty means everyone. */
  keys: PermissionKey[];
  /** Plan entitlement the link needs (in the plan, or kept read-only after a downgrade). */
  feature?: string;
}

/** Amenities need a Standard plan (spec 18 section 2.2); read-only after a downgrade still lists bookings. */
const AMENITIES = AMENITY_FEATURE;

/** Links to the module 09 resident screens (phone-first: a row that scrolls sideways). */
export const RESIDENT_NAV: Item[] = [
  { href: '/resident/home', label: 'My home', keys: [RES.household.view] },
  { href: '/resident/bills', label: 'Bills', keys: [RES.dues.view] },
  { href: '/resident/pay', label: 'Pay', keys: [RES.payments.view] },
  { href: '/resident/finances', label: 'Society finances', keys: [RES.finances.view] },
  { href: '/resident/deposits', label: 'Deposits', keys: [RES.dues.view] },
  { href: '/resident/join', label: 'Join a society', keys: [] },
  { href: '/resident/confirm', label: 'Confirm requests', keys: [RES.household.view] },
  { href: '/resident/tenant', label: 'My tenant', keys: [RES.household.view] },
  { href: '/resident/requests', label: 'Requests', keys: [RES.requests.view] },
  { href: '/resident/amenities', label: 'Amenities', keys: [RES.amenities.view], feature: AMENITIES },
  { href: '/resident/bookings', label: 'My bookings', keys: [RES.amenities.view], feature: AMENITIES },
  // module 19: My parking, Add vehicle, Waitlist (needs `parking.vehicle_registry`, Standard)
  { href: '/resident/parking', label: 'Parking', keys: [RES.household.view], feature: PARKING_ME_FEATURE },
  // module 20: Daily help (needs `staff.multi_flat_help_linking`, Standard)
  {
    href: '/resident/daily-help',
    label: 'Daily help',
    keys: [RES.household.view],
    feature: STAFF_FEATURE.multiFlatLinking,
  },
  // module 21: own flat meter consumption (needs `assets.resident_consumption_view`, Premium)
  {
    href: '/resident/consumption',
    label: 'Water usage',
    keys: [RES.dues.view],
    feature: VENDORS_FEATURE.residentConsumption,
  },
  // module 22: governance home, meetings, polls and votes, elections (Premium; the roll decides who votes)
  {
    href: '/resident/governance',
    label: 'Governance',
    keys: [RES.polls.view],
    feature: GOVERNANCE_FEATURE.timeline,
  },
  {
    href: '/resident/meetings',
    label: 'Meetings',
    keys: [RES.polls.view],
    feature: GOVERNANCE_FEATURE.meetingScheduler,
  },
  {
    href: '/resident/polls',
    label: 'Polls and votes',
    keys: [RES.polls.view],
    feature: GOVERNANCE_FEATURE.polls,
  },
  {
    href: '/resident/elections',
    label: 'Elections',
    keys: [RES.polls.view],
    feature: GOVERNANCE_FEATURE.elections,
  },
  // module 23: society documents, certificates, membership, rules and my violations (`resident.documents.view`)
  {
    href: '/resident/society-documents',
    label: 'Society documents',
    keys: [RES.documents.view],
    feature: DOCUMENTS_FEATURE.folderRepository,
  },
  {
    href: '/resident/certificates',
    label: 'Certificates',
    keys: [RES.documents.view],
    feature: DOCUMENTS_FEATURE.certificateDesk,
  },
  {
    href: '/resident/membership',
    label: 'My membership',
    keys: [RES.documents.view],
    feature: DOCUMENTS_FEATURE.statutoryRegisters,
  },
  {
    href: '/resident/rule-book',
    label: 'Rules',
    keys: [RES.documents.view],
    feature: DOCUMENTS_FEATURE.ruleBook,
  },
  {
    href: '/resident/violations',
    label: 'My violations',
    keys: [RES.documents.view],
    feature: DOCUMENTS_FEATURE.ruleBook,
  },
  { href: '/resident/notices', label: 'Notices', keys: [PERMISSIONS.resident.notices.view] },
  { href: '/resident/inbox', label: 'Inbox', keys: [RES.home.view] },
  { href: '/resident/notification-settings', label: 'Notification settings', keys: [RES.home.view] },
  { href: '/resident/help', label: 'Help', keys: [PERMISSIONS.resident.helpdesk.view] },
  { href: '/resident/approvals', label: 'Approvals', keys: [RES.requests.view] },
  { href: '/resident/directory', label: 'Directory', keys: [RES.community.view] },
  { href: '/resident/committee', label: 'Committee', keys: [RES.home.view] },
  { href: '/resident/privacy', label: 'Privacy', keys: [RES.home.view] },
  { href: '/resident/emergency', label: 'Emergency profile', keys: [RES.home.view] },
  { href: '/resident/pets', label: 'My pets', keys: [RES.home.view] },
  { href: '/resident/documents', label: 'My documents', keys: [RES.home.view] },
];

const WATER_USAGE_HREF = '/resident/consumption';

/** Plan check like `useReadableFeature`: the loaded entitlements, else `features` of `/auth/me`. */
function readable(me: Me, key: string): boolean {
  const e = entitlementsStore.get();
  if (e) return e.features.includes(key) || e.readOnlyFeatures.includes(key);
  return me.features.includes(key);
}

export function visibleResidentNav(me: Me | null): Item[] {
  return RESIDENT_NAV.filter(
    i =>
      (i.keys.length === 0 || (!!me && i.keys.some(k => hasPermission(me, k)))) &&
      (!i.feature || (!!me && readable(me, i.feature))),
  );
}

/** The resident frame: name, "Open <other app>" (single sign-in address) and Sign out, above the section links. */
export function ResidentNav({ children }: { children: ReactNode }) {
  const { me } = useMe();
  useEntitlements(); // the menu follows the plan
  const path = usePathname() ?? '';
  const allowed = visibleResidentNav(me);
  // S14: Water usage is hidden when none of the caller's flats has a billable water meter.
  const waterKey = me ? `${me.user.id}:${me.activeSocietyId ?? ''}` : null;
  const waterShown = useWaterUsageShown(
    waterKey,
    allowed.some(i => i.href === WATER_USAGE_HREF),
  );
  const items = waterShown ? allowed : allowed.filter(i => i.href !== WATER_USAGE_HREF);
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    // Keep the active link visible in the sideways-scrolling row.
    const el = listRef.current?.querySelector('[aria-current="page"]');
    if (el && typeof el.scrollIntoView === 'function')
      el.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [path]);
  return (
    <div>
      <nav
        aria-label="Resident sections"
        className="sticky top-0 z-30 border-b border-[var(--line)] bg-[rgba(251,247,240,0.95)]"
      >
        <div className="mx-auto flex max-w-[1100px] flex-wrap items-center justify-between gap-2 px-4 pt-2.5">
          <p className="text-[16px] font-bold">SocietyApp</p>
          <div className="flex flex-wrap items-center gap-2">
            <NotificationBell app="RESIDENT" />
            <SwitchAppButton />
            <Button variant="glass" size="sm" onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
        </div>
        <ul ref={listRef} className="mx-auto flex max-w-[1100px] gap-1 overflow-x-auto px-3 py-2">
          {items.map(i => (
            <li key={i.href} className="shrink-0">
              <Link
                href={i.href}
                aria-current={path === i.href || path.startsWith(i.href + '/') ? 'page' : undefined}
                className={cx(
                  'block whitespace-nowrap rounded-full px-3.5 py-2 text-[13.5px] font-semibold',
                  path === i.href || path.startsWith(i.href + '/')
                    ? 'bg-navy text-[#FDF8EE]'
                    : 'text-ink-2 hover:bg-black/5',
                )}
              >
                {i.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {children}
    </div>
  );
}
