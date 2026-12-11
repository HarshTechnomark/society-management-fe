/**
 * Every resident screen of modules 09-23 with the tab it lives in (spec 25 section 11.1), the permission keys and the
 * plan key it needs. It replaces the old row of links (`ResidentNav`): the tab hubs (Pay and Visitors: part b; Help,
 * Community and Profile: part c) list the entries of their tab that `visibleDestinations` returns.
 * Hiding is a convenience; the API decides. Water usage also needs a billable meter (module 21 S14,
 * `useWaterUsageShown`), which the Pay hub checks.
 */
import { PERMISSIONS, type PermissionKey } from '@/constants/permissions';
import { DOCUMENTS_FEATURE } from '@/components/documents/keys';
import { GOVERNANCE_FEATURE } from '@/components/governance/keys';
import { hasPermission } from '@/hooks/usePermission';
import { entitlementsStore } from '@/lib/entitlements';
import { residentHref } from '@/lib/resident/routes';
import type { Me } from '@/types/auth';
import type { TabKey } from '@/types/resident';

const RES = PERMISSIONS.resident;
const AMENITIES = 'amenities.amenity_catalogue';
const PARKING = 'parking.vehicle_registry';
const DAILY_HELP = 'staff.multi_flat_help_linking';
const WATER = 'assets.resident_consumption_view';

export interface Destination {
  tab: TabKey;
  href: string;
  label: string;
  /** Any one of these keys shows the entry; empty means everyone signed in. */
  keys: PermissionKey[];
  /** Plan entitlement the entry needs (in the plan, or kept read-only after a downgrade). */
  feature?: string;
}

const d = (
  tab: TabKey,
  path: string,
  label: string,
  keys: PermissionKey[],
  feature?: string,
): Destination => ({
  tab,
  href: residentHref(path),
  label,
  keys,
  ...(feature ? { feature } : {}),
});

export const RESIDENT_DESTINATIONS: Destination[] = [
  // Pay
  d('PAY', '/pay', 'Pay', [RES.payments.view]),
  d('PAY', '/pay/invoices', 'Bills', [RES.dues.view]),
  d('PAY', '/pay/receipts', 'Receipts', [RES.payments.view]),
  d('PAY', '/pay/collections', 'Collections', [RES.dues.view]),
  d('PAY', '/pay/advance', 'Advance', [RES.payments.view]),
  d('PAY', '/pay/autopay', 'AutoPay', [RES.payments.view]),
  d('PAY', '/pay/deposits', 'Deposits', [RES.dues.view]),
  // module 21: own flat meter consumption (Premium)
  d('PAY', '/pay/water', 'Water usage', [RES.dues.view], WATER),
  // Visitors
  d('VISITORS', '/visitors/help', 'Daily help', [RES.household.view], DAILY_HELP),
  d('VISITORS', '/visitors/parking', 'Guest parking', [RES.visitors.view, RES.household.view], PARKING),
  // Help
  d('HELP', '/help', 'Complaints', [RES.helpdesk.view]),
  d('HELP', '/help/issues', 'Building issues', [RES.helpdesk.view]),
  d('HELP', '/help/emergency-profile', 'Emergency profile', [RES.home.view]),
  d('HELP', '/help/requests', 'Approvals', [RES.requests.view]),
  d('HELP', '/help/transparency', 'How we are doing', [RES.helpdesk.view]),
  // Community
  d('COMMUNITY', '/community/notices', 'Notices', [RES.notices.view]),
  d('COMMUNITY', '/community/finances', 'Society finances', [RES.finances.view]),
  d('COMMUNITY', '/community/amenities', 'Amenities', [RES.amenities.view], AMENITIES),
  d('COMMUNITY', '/community/bookings', 'My bookings', [RES.amenities.view], AMENITIES),
  // module 22 (Premium; the roll decides who votes)
  d('COMMUNITY', '/community/governance', 'Governance', [RES.polls.view], GOVERNANCE_FEATURE.timeline),
  d('COMMUNITY', '/community/meetings', 'Meetings', [RES.polls.view], GOVERNANCE_FEATURE.meetingScheduler),
  d('COMMUNITY', '/community/polls', 'Polls and votes', [RES.polls.view], GOVERNANCE_FEATURE.polls),
  d('COMMUNITY', '/community/elections', 'Elections', [RES.polls.view], GOVERNANCE_FEATURE.elections),
  // module 23
  d(
    'COMMUNITY',
    '/community/documents',
    'Society documents',
    [RES.documents.view],
    DOCUMENTS_FEATURE.folderRepository,
  ),
  d(
    'COMMUNITY',
    '/community/certificates',
    'Certificates',
    [RES.documents.view],
    DOCUMENTS_FEATURE.certificateDesk,
  ),
  d('COMMUNITY', '/community/rules', 'Rules', [RES.documents.view], DOCUMENTS_FEATURE.ruleBook),
  d('COMMUNITY', '/community/violations', 'My violations', [RES.documents.view], DOCUMENTS_FEATURE.ruleBook),
  d('COMMUNITY', '/community/directory', 'Directory', [RES.community.view]),
  d('COMMUNITY', '/community/committee', 'Committee', [RES.home.view]),
  // Profile
  d('PROFILE', '/profile/home', 'My home', [RES.household.view]),
  d('PROFILE', '/profile/home/join-requests', 'Confirm requests', [RES.household.view]),
  d('PROFILE', '/profile/tenancy', 'My tenant', [RES.household.view]),
  d('PROFILE', '/profile/parking', 'Parking', [RES.household.view], PARKING),
  d('PROFILE', '/profile/pets', 'My pets', [RES.home.view]),
  d('PROFILE', '/profile/requests', 'Requests', [RES.requests.view]),
  d('PROFILE', '/profile/documents', 'My documents', [RES.home.view]),
  d(
    'PROFILE',
    '/profile/membership',
    'My membership',
    [RES.documents.view],
    DOCUMENTS_FEATURE.statutoryRegisters,
  ),
  d('PROFILE', '/profile/notifications', 'Notification settings', [RES.home.view]),
  d('PROFILE', '/profile/security', 'Security', []),
  d('PROFILE', '/profile/privacy', 'Privacy', [RES.home.view]),
  d('PROFILE', '/join', 'Join a society', []),
];

/** Plan check like `useReadableFeature`: the loaded entitlements, else `features` of `/auth/me`. */
function readable(me: Me, key: string): boolean {
  const e = entitlementsStore.get();
  if (e) return e.features.includes(key) || e.readOnlyFeatures.includes(key);
  return me.features.includes(key);
}

/** The entries `me` may open, optionally of one tab. */
export function visibleDestinations(me: Me | null, tab?: TabKey): Destination[] {
  return RESIDENT_DESTINATIONS.filter(
    i =>
      (!tab || i.tab === tab) &&
      (i.keys.length === 0 || (!!me && i.keys.some(k => hasPermission(me, k)))) &&
      (!i.feature || (!!me && readable(me, i.feature))),
  );
}
