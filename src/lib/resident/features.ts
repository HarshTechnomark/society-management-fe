/**
 * What the shell may show (spec 25 section 2 and 8.2). The server answer of `GET /me/app-config` is the source; this
 * file only (1) reads the visible tabs from it and (2) builds the same answer on the client from `/auth/me` (permissions)
 * and the plan entitlements while the BFF route is not served (404), so the app never shows a hard-coded role view.
 */
import { DOCUMENTS_FEATURE } from '@/components/documents/keys';
import { GOVERNANCE_FEATURE } from '@/components/governance/keys';
import { PERMISSIONS } from '@/constants/permissions';
import type { Me } from '@/types/auth';
import type { AppConfig, AppFeature, AppFeatures, TabKey } from '@/types/resident';
import { TAB_KEYS } from '@/types/resident';

const RES = PERMISSIONS.resident;

/**
 * Mirror of the BE `FEATURES` table (`resident.constants.ts`, README 2.2): a feature is on when the user holds ANY of
 * `perms` and ANY of `ents` is in the plan (`[]` = every plan). Society settings (committee, finances) are not known on
 * the client and count as on; `off` = module not built (30), never on.
 */
interface Rule {
  perms: string[];
  ents: string[];
  off?: true;
}
const rule = (perms: string[], ents: string[] = [], off?: true): Rule => ({ perms, ents, off });
const P = {
  home: RES.home.view,
  dues: RES.dues.view,
  pay: RES.payments.view,
  payCreate: RES.payments.create,
  household: RES.household.view,
  visitors: RES.visitors.view,
  helpdesk: RES.helpdesk.view,
  helpdeskCreate: RES.helpdesk.create,
  notices: RES.notices.view,
  amenities: RES.amenities.view,
  polls: RES.polls.view,
  community: RES.community.view,
  documents: RES.documents.view,
  requests: RES.requests.view,
  finances: RES.finances.view,
};
const FEATURE_RULES: Record<AppFeature, Rule> = {
  dues: rule([P.dues]),
  payments: rule([P.pay]),
  autopay: rule([P.pay], ['payments.upi_autopay_mandates', 'payments.e_nach_mandates']),
  collections: rule([P.dues, P.finances], ['billing.festival_and_event_collections']),
  receipts: rule([P.pay], ['payments.receipts']),
  advance: rule([P.pay], ['payments.unit_wallet']),
  declaredTransfer: rule([P.payCreate], ['payments.resident_declared_transfers']),
  statement: rule([P.dues], ['billing.statement_of_account']),
  deposits: rule([P.dues], ['accounting.deposits_ledger']),
  waterUsage: rule([P.dues], ['assets.resident_consumption_view']),
  visitors: rule([P.visitors], ['visitor.walk_in_with_resident_approval', 'visitor.pre_approved_invites']),
  walkInApproval: rule([P.visitors], ['visitor.walk_in_with_resident_approval']),
  passes: rule([P.visitors], ['visitor.pre_approved_invites']),
  recurringPasses: rule([P.visitors], ['visitor.frequent_recurring_passes']),
  deliveries: rule([P.visitors], ['visitor.leave_at_gate_parcel_room']),
  domesticHelp: rule([P.household], ['staff.multi_flat_help_linking']),
  guestParking: rule([P.visitors], ['parking.guest_parking_pre_booking']),
  helpdesk: rule([P.helpdesk], ['helpdesk.raise_ticket']),
  buildingIssues: rule([P.helpdesk], ['helpdesk.affected_residents_updates']),
  publicIssueBoard: rule([P.helpdesk], ['helpdesk.public_community_issue_board']),
  qrTicketing: rule([P.helpdeskCreate], ['helpdesk.qr_code_ticketing']),
  // module 26 (BE `resident.constants.ts` FEATURES)
  communityFeed: rule([P.community], ['community.community_feed']),
  events: rule([P.community], ['community.events_with_rsvp']),
  marketplace: rule([P.community], ['community.marketplace_and_classifieds']),
  groups: rule([P.community], ['community.interest_groups_and_clubs']),
  lostFound: rule([P.community], ['community.lost_and_found']),
  polls: rule([P.polls], [GOVERNANCE_FEATURE.polls]),
  elections: rule([P.polls], [GOVERNANCE_FEATURE.elections]),
  meetings: rule([P.polls], [GOVERNANCE_FEATURE.meetingScheduler]),
  surveys: rule([P.notices], ['communication.surveys_with_analytics']),
  notices: rule([P.notices]),
  amenities: rule([P.amenities], ['amenities.amenity_catalogue']),
  documents: rule([P.documents], [DOCUMENTS_FEATURE.folderRepository]),
  certificates: rule([P.documents], [DOCUMENTS_FEATURE.certificateDesk]),
  ruleBook: rule([P.documents], [DOCUMENTS_FEATURE.ruleBook]),
  directory: rule([P.community], ['residents.resident_directory']),
  committee: rule([P.home], ['governance.committee_terms']),
  finances: rule([P.finances]),
  household: rule([P.household], ['residents.person_registry']),
  familyMembers: rule([P.household], ['residents.family_members']),
  pets: rule([P.home], ['residents.pets_registry']),
  emergencyProfile: rule([P.home], ['residents.emergency_profile']),
  tenancies: rule([P.household], ['residents.tenancies']),
  moveRequests: rule([P.requests], ['residents.move_in_workflow', 'residents.move_out_workflow']),
  renovationPermits: rule([P.requests], ['residents.renovation_permits']),
  ownershipTransfer: rule([P.requests], ['residents.ownership_transfer']),
  vehicles: rule([P.household], ['parking.vehicle_registry']),
  parkingWaitlist: rule([P.household], ['parking.waitlist_fair_lottery']),
  approvalRequests: rule([P.requests, P.amenities], ['approvals.unified_inbox']),
  sos: rule([P.home]),
  // module 30 leaves only the layout slot
  assistant: rule([P.home], [], true),
};

/** Community entries (11.9) that make the Community tab visible. */
export const COMMUNITY_FEATURES: AppFeature[] = [
  'notices',
  'surveys',
  'events',
  'communityFeed',
  'marketplace',
  'groups',
  'lostFound',
  'polls',
  'elections',
  'meetings',
  'amenities',
  'documents',
  'directory',
  'committee',
  'finances',
];
const VISITOR_FEATURES: AppFeature[] = [
  'walkInApproval',
  'passes',
  'deliveries',
  'domesticHelp',
  'guestParking',
];

export function deriveFeatures(permissions: string[], entitlements: string[]): AppFeatures {
  const out: AppFeatures = {};
  for (const [k, r] of Object.entries(FEATURE_RULES) as [AppFeature, Rule][])
    out[k] =
      !r.off &&
      r.perms.some(p => permissions.includes(p)) &&
      (r.ents.length === 0 || r.ents.some(e => entitlements.includes(e)));
  return out;
}

/** Tab rules of 8.2 over permissions and features (never role names, BR-25-12). */
export function deriveTabs(permissions: string[], features: AppFeatures, hasSociety: boolean): TabKey[] {
  if (!hasSociety) return ['HOME', 'PROFILE'];
  const has = (k: string) => permissions.includes(k);
  const tabs: TabKey[] = ['HOME'];
  if (has(RES.dues.view) || has(RES.payments.view)) tabs.push('PAY');
  if (has(RES.visitors.view) && VISITOR_FEATURES.some(f => features[f])) tabs.push('VISITORS');
  if (has(RES.helpdesk.view) || has(RES.home.view)) tabs.push('HELP');
  if (COMMUNITY_FEATURES.some(f => features[f])) tabs.push('COMMUNITY');
  tabs.push('PROFILE');
  return tabs;
}

/**
 * A client-built `app-config` (spec 8.2 shape) from `/auth/me` and the plan, used only while `GET /me/app-config`
 * answers 404 (BFF not deployed). `derived: true` marks it; numbers the client cannot know keep the spec defaults.
 */
export function deriveAppConfig(me: Me, entitlements: string[] | null): AppConfig {
  const membership = me.memberships.find(m => m.societyId === me.activeSocietyId) ?? null;
  const status = (membership?.societyStatus ?? 'ACTIVE').toUpperCase();
  const features = membership ? deriveFeatures(me.permissions, entitlements ?? me.features) : {};
  const closed = status === 'CLOSED';
  const tabs = closed ? [] : deriveTabs(me.permissions, features, !!membership);
  return {
    client: { minVersion: null, latestVersion: null, reloadRequired: false },
    serverTime: null,
    society: membership
      ? {
          id: membership.societyId,
          name: membership.societyName,
          city: membership.city,
          status,
          timezone: 'Asia/Kolkata',
          locale: null,
          logoUrl: null,
          contactPhone: null,
          contactEmail: null,
          officeHours: null,
          branding: null,
        }
      : null,
    units: [],
    tabs: TAB_KEYS.map(key => ({ key, visible: tabs.includes(key) })),
    features: closed ? {} : features,
    finance: { visible: !!features.finances, level: features.finances ? 'BALANCE' : null },
    settings: {
      allowPartialPayments: false,
      allowAdvancePayments: false,
      deliveryDefault: null,
      groundFloorLabel: null,
      areaDisplayUnit: null,
      committeeVisible: true,
    },
    i18n: { uiLocales: ['en-IN', 'hi-IN', 'mr-IN', 'gu-IN'], resolvedLocale: 'en-IN' },
    push: { available: false, vapidKeyPath: null },
    emergencyNumbers: { national: '112', police: '100', fire: '101', ambulance: '102' },
    limits: { ticketPhotosMax: 5, ticketPhotoMaxMb: 25, visitorPassMaxEntries: 20 },
    attention: [],
    banner: closed
      ? { kind: 'CLOSED', textKey: 'banner.closed' }
      : status === 'SUSPENDED'
        ? { kind: 'SUSPENDED', textKey: 'banner.suspended' }
        : null,
    derived: true,
  };
}

/** The tabs to draw, in the fixed order of 11.1. A closed society draws none (BR-25-30). */
export function visibleTabs(config: AppConfig | null): TabKey[] {
  if (!config) return [];
  if (config.society?.status === 'CLOSED') return [];
  const on = new Set(config.tabs.filter(t => t.visible).map(t => t.key));
  return TAB_KEYS.filter(k => on.has(k));
}
