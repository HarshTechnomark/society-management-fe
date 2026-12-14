/**
 * Module 25 (resident app BFF) shapes, spec section 8. The mappers in `@/services/residentMappers` turn the raw API
 * answers into these; screens never read a raw field. Money is integer paise (`*Paise`), times are ISO strings.
 */
import type { UiLocale } from '@/lib/i18n/locale';

// ---------------------------------------------------------------- shared

export type UnitRelation = 'OWNER' | 'CO_OWNER' | 'TENANT' | 'FAMILY' | 'CARETAKER';
export const UNIT_RELATIONS: UnitRelation[] = ['OWNER', 'CO_OWNER', 'TENANT', 'FAMILY', 'CARETAKER'];

// ---------------------------------------------------------------- 8.2 app-config

export type TabKey = 'HOME' | 'PAY' | 'VISITORS' | 'HELP' | 'COMMUNITY' | 'PROFILE';
export const TAB_KEYS: TabKey[] = ['HOME', 'PAY', 'VISITORS', 'HELP', 'COMMUNITY', 'PROFILE'];

/** `features.*` of 8.2: true only when the owner module's entitlement is on and the permission is held. */
export const APP_FEATURE_KEYS = [
  'dues',
  'payments',
  'autopay',
  'collections',
  'receipts',
  'advance',
  'declaredTransfer',
  'statement',
  'deposits',
  'waterUsage',
  'visitors',
  'walkInApproval',
  'passes',
  'recurringPasses',
  'deliveries',
  'domesticHelp',
  'guestParking',
  'helpdesk',
  'buildingIssues',
  'publicIssueBoard',
  'qrTicketing',
  'communityFeed',
  'events',
  'marketplace',
  'groups',
  'lostFound',
  'notices',
  'polls',
  'elections',
  'meetings',
  'surveys',
  'amenities',
  'documents',
  'certificates',
  'ruleBook',
  'directory',
  'committee',
  'finances',
  'household',
  'familyMembers',
  'pets',
  'emergencyProfile',
  'tenancies',
  'moveRequests',
  'renovationPermits',
  'ownershipTransfer',
  'vehicles',
  'parkingWaitlist',
  'approvalRequests',
  'sos',
  'assistant',
] as const;
export type AppFeature = (typeof APP_FEATURE_KEYS)[number];
export type AppFeatures = Partial<Record<AppFeature, boolean>>;

export type SocietyStatus = 'ACTIVE' | 'SUSPENDED' | 'PAST_DUE' | 'CLOSED' | string;

export interface AppConfigSociety {
  id: number;
  name: string;
  city: string | null;
  status: SocietyStatus;
  timezone: string;
  locale: string | null;
  logoUrl: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  officeHours: { open: string; close: string } | null;
  branding: { primaryHex: string | null; logoUrl: string | null } | null;
}

export interface AppConfigUnit {
  unitId: number;
  label: string;
  relation: UnitRelation;
}

export interface AttentionSociety {
  societyId: number;
  societyName: string;
  unread: number;
  pendingVisitors: number;
}

export interface AppBanner {
  kind: 'SUSPENDED' | 'CLOSED';
  textKey: 'banner.suspended' | 'banner.closed';
}

export interface AppConfig {
  client: { minVersion: string | null; latestVersion: string | null; reloadRequired: boolean };
  serverTime: string | null;
  society: AppConfigSociety | null;
  units: AppConfigUnit[];
  tabs: { key: TabKey; visible: boolean }[];
  features: AppFeatures;
  finance: { visible: boolean; level: 'BALANCE' | 'FULL' | null };
  settings: {
    allowPartialPayments: boolean;
    allowAdvancePayments: boolean;
    deliveryDefault: string | null;
    groundFloorLabel: string | null;
    areaDisplayUnit: string | null;
    committeeVisible: boolean;
  };
  i18n: { uiLocales: UiLocale[]; resolvedLocale: UiLocale };
  push: { available: boolean; vapidKeyPath: string | null };
  emergencyNumbers: { national: string; police: string; fire: string; ambulance: string };
  limits: { ticketPhotosMax: number; ticketPhotoMaxMb: number; visitorPassMaxEntries: number };
  attention: AttentionSociety[];
  banner: AppBanner | null;
  /** True when built on the client from `/auth/me` because `GET /me/app-config` is not served (404). */
  derived?: boolean;
}

// ---------------------------------------------------------------- 8.3 / 8.4 preferences

export type ThemeMode = 'SYSTEM' | 'LIGHT' | 'DARK';
export type TextSize = 'NORMAL' | 'LARGE' | 'XLARGE';

export const HOME_CARD_KEYS = [
  'header',
  'dues',
  'snapshot',
  'visitors',
  'notices',
  'issues',
  'upcoming',
  'dailyHelp',
  'actions',
  'tips',
  'committee',
  'layout',
] as const;
export type HomeCardKey = (typeof HOME_CARD_KEYS)[number];

export const QUICK_ACTION_KEYS = [
  'PAY',
  'INVITE_GUEST',
  'RAISE_COMPLAINT',
  'REPORT_BUILDING_ISSUE',
  'BOOK_AMENITY',
  'NOTICES',
  'DAILY_HELP',
  'GATE_PASS',
  'RECEIPTS',
  'STATEMENT',
  'POLLS',
  'DOCUMENTS',
  'PARKING',
  'HOUSEHOLD',
  'COMMITTEE',
  'SOCIETY_FINANCES',
] as const;
export type QuickActionKey = (typeof QUICK_ACTION_KEYS)[number];

export const TIP_KEYS = [
  'addFamily',
  'addVehicle',
  'installApp',
  'gateAlerts',
  'emergencyProfile',
  'completeProfile',
  'addPet',
  'tryAmenity',
  'setLanguage',
  'simpleMode',
] as const;
export type TipKey = (typeof TIP_KEYS)[number];

export const SEEN_VERSION_KEYS = [
  'whatsNew',
  'terms',
  'privacy',
  'tour',
  'committee',
  'financesIntro',
] as const;
export type SeenVersionKey = (typeof SEEN_VERSION_KEYS)[number];

export interface HomeLayoutPref {
  cardOrder: HomeCardKey[] | null;
  hiddenCards: HomeCardKey[];
  quickActions: QuickActionKey[] | null;
}

export interface Preferences {
  language: UiLocale | null;
  effectiveLanguage: UiLocale;
  themeMode: ThemeMode;
  textSize: TextSize;
  highContrast: boolean;
  simpleMode: boolean;
  /** `{ "<societyId>": unitId }`. */
  defaultUnitBySociety: Record<string, number>;
  homeLayout: HomeLayoutPref;
  dismissedTips: TipKey[];
  lastSeenVersions: Partial<Record<SeenVersionKey, string>>;
  lastHomeSeenAt: string | null;
  onboardingCompletedAt: string | null;
  pushPromptSnoozedUntil: string | null;
  version: number;
}

/** PATCH body of 8.4 without `version` (the store adds it). `null` resets a key where the spec allows it. */
export interface PreferencesPatch {
  language?: UiLocale | null;
  themeMode?: ThemeMode;
  textSize?: TextSize;
  highContrast?: boolean;
  simpleMode?: boolean;
  defaultUnitBySociety?: Record<string, number | null>;
  homeLayout?: {
    cardOrder?: HomeCardKey[] | null;
    hiddenCards?: HomeCardKey[] | null;
    quickActions?: QuickActionKey[] | null;
  };
  dismissedTips?: TipKey[];
  removeTips?: TipKey[];
  lastSeenVersions?: Partial<Record<SeenVersionKey, string>>;
  lastHomeSeenAt?: string;
  onboardingCompletedAt?: string | null;
  pushPromptSnoozedUntil?: string | null;
}

// ---------------------------------------------------------------- 8.5 / 8.6 units

export interface MyUnit {
  unitId: number;
  label: string;
  buildingName: string | null;
  relation: UnitRelation;
  isDefault: boolean;
  /** Null when the caller may not see dues for this unit. */
  outstandingPaise: number | null;
  overduePaise: number | null;
  pendingVisitors: number;
}

export interface MyUnits {
  defaultUnitId: number | null;
  units: MyUnit[];
}

// ---------------------------------------------------------------- 8.1 home

export type CardStatus = 'OK' | 'EMPTY' | 'HIDDEN' | 'ERROR';
export type HiddenReason = 'NO_PERMISSION' | 'NOT_IN_PLAN' | 'SETTING_OFF' | 'NOT_APPLICABLE';
export type CardErrorCode = 'UPSTREAM_TIMEOUT' | 'UPSTREAM_ERROR' | string;

/** A card of `GET /me/home`: the status plus the card's own fields when OK or EMPTY. */
export type HomeCard<T> =
  | ({ status: 'OK' | 'EMPTY' } & T)
  | { status: 'HIDDEN'; reason: HiddenReason }
  | { status: 'ERROR'; code: CardErrorCode };

export interface HeaderCard {
  greetingName: string;
  unitLabel: string | null;
  relation: UnitRelation | null;
  unreadNotifications: number;
  pendingVisitorApprovals: number;
  activeEmergency: { id: number; type: string; title: string } | null;
  activeSos: { id: number; status: string } | null;
}
export interface DuesCard {
  outstandingPaise: number;
  overduePaise: number;
  nextDueDate: string | null;
  openInvoiceCount: number;
  advanceBalancePaise: number;
  optionalCollections: { id: number; title: string; suggestedPaise: number | null }[];
  rebateNote: string | null;
  gatewayReady: boolean;
  payEnabled: boolean;
}
export interface SnapshotCard {
  balance: {
    level: 'BALANCE' | 'FULL';
    totalPaise: number;
    inBankPaise: number;
    clearingPaise: number;
    cashPaise: number;
    changedAt: string | null;
  } | null;
  collections: {
    id: number;
    title: string;
    collectedPaise: number;
    targetPaise: number | null;
    pct: number | null;
    contributorFlats: number;
    totalFlats: number;
    myStatus: string | null;
  }[];
  buildingIssuesOpen: number | null;
}
export interface VisitorsCard {
  pending: {
    entryId: number;
    name: string;
    purpose: string | null;
    gateName: string | null;
    expiresAt: string | null;
    hasPhoto: boolean;
  }[];
  today: { entryId: number; name: string; status: string }[];
  parcelsAtGate: number;
}
export interface NoticesCard {
  items: {
    id: number;
    title: string;
    category: string | null;
    isImportant: boolean;
    ackRequired: boolean;
    isRead: boolean;
    publishedAt: string | null;
  }[];
  unreadCount: number;
  pinned: number | null;
}
export interface IssuesCard {
  building: {
    ticketId: number;
    title: string;
    status: string;
    priority: string | null;
    reportedAt: string | null;
  }[];
  myOpenTickets: number;
}
export interface UpcomingCard {
  items: {
    type: 'BOOKING' | 'EVENT' | 'MEETING' | string;
    id: number;
    title: string;
    startsAt: string;
    status: string | null;
  }[];
}
export interface DailyHelpCard {
  items: { linkId: number; name: string; helpType: string | null; todayState: string | null }[];
}
export interface ActionsCard {
  openPolls: number;
  openSurveys: number;
  ackRequiredNotices: number;
  myRequestsWaiting: number;
}
export interface TipsCard {
  items: { key: TipKey | string; titleKey: string; deepLink: string | null }[];
}
export interface CommitteeCard {
  pendingApprovals: number;
  adminAppUrl: string | null;
}
export interface LayoutCard {
  cardOrder: HomeCardKey[];
  hiddenCards: HomeCardKey[];
  quickActions: QuickActionKey[];
  simpleMode: boolean;
}

export interface HomeCards {
  header?: HomeCard<HeaderCard>;
  dues?: HomeCard<DuesCard>;
  snapshot?: HomeCard<SnapshotCard>;
  visitors?: HomeCard<VisitorsCard>;
  notices?: HomeCard<NoticesCard>;
  issues?: HomeCard<IssuesCard>;
  upcoming?: HomeCard<UpcomingCard>;
  dailyHelp?: HomeCard<DailyHelpCard>;
  actions?: HomeCard<ActionsCard>;
  tips?: HomeCard<TipsCard>;
  committee?: HomeCard<CommitteeCard>;
  layout?: HomeCard<LayoutCard>;
}

export interface HomeData {
  unitId: number | null;
  generatedAt: string | null;
  cards: HomeCards;
}

export interface HomeQuery {
  unitId?: number | null;
  cards?: HomeCardKey[];
  touch?: boolean;
}

// ---------------------------------------------------------------- 8.7 search

export type SearchType = 'INVOICE' | 'NOTICE' | 'TICKET' | 'DOCUMENT' | 'AMENITY';
export const SEARCH_TYPES: SearchType[] = ['INVOICE', 'NOTICE', 'TICKET', 'DOCUMENT', 'AMENITY'];

export interface SearchResult {
  type: SearchType;
  id: number;
  title: string;
  subtitle: string | null;
  /** App path of the route map (`/help/issues/508`); resolve with `resolveDeepLink`. */
  deepLink: string | null;
}
export interface SearchResults {
  q: string;
  results: SearchResult[];
  skipped: SearchType[];
}
export interface SearchQuery {
  q: string;
  types?: SearchType[];
  unitId?: number | null;
  limit?: number;
}

// ---------------------------------------------------------------- 8.8 - 8.10 data export

export type DataExportStatus = 'NONE' | 'QUEUED' | 'RUNNING' | 'READY' | 'FAILED' | 'EXPIRED';

export interface DataExport {
  status: DataExportStatus;
  requestedAt: string | null;
  readyAt: string | null;
  expiresAt: string | null;
  canRequestAfter: string | null;
  sizeBytes: number | null;
  error: string | null;
}
export interface DataExportDownload {
  url: string;
  expiresAt: string | null;
  fileName: string | null;
  sizeBytes: number | null;
}
