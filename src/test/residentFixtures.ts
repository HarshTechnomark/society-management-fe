/**
 * Module 25 raw API answers (spec 25 section 8 examples) for tests with a mocked API. Part helpers reuse them:
 * `appConfigRaw({ features: { ... } })`, `homeRaw({ dues: { status: 'HIDDEN', reason: 'NO_PERMISSION' } })`.
 */
import { ok } from './helpers';

export const ALL_TABS = ['HOME', 'PAY', 'VISITORS', 'HELP', 'COMMUNITY', 'PROFILE'];

export const appConfigRaw = (over: Record<string, unknown> = {}, tabs: string[] = ALL_TABS) => ({
  client: { minVersion: '2026.10.0', latestVersion: '2026.10.3', reloadRequired: false },
  serverTime: '2026-10-30T04:12:09.114Z',
  society: {
    id: 1,
    name: 'Sky Heights CHS',
    city: 'Pune',
    status: 'ACTIVE',
    timezone: 'Asia/Kolkata',
    locale: 'en-IN',
    logoUrl: null,
    contactPhone: '9820099999',
    contactEmail: 'office@skyheights.in',
    officeHours: { open: '09:00', close: '18:00' },
    branding: null,
  },
  units: [{ unitId: 51, label: 'B-1204', relation: 'OWNER' }],
  tabs: ALL_TABS.map(key => ({ key, visible: tabs.includes(key) })),
  features: {
    dues: true,
    payments: true,
    autopay: false,
    collections: true,
    receipts: true,
    advance: true,
    declaredTransfer: true,
    statement: true,
    deposits: true,
    waterUsage: false,
    visitors: true,
    walkInApproval: true,
    passes: true,
    recurringPasses: true,
    deliveries: true,
    domesticHelp: true,
    guestParking: true,
    helpdesk: true,
    buildingIssues: true,
    publicIssueBoard: true,
    qrTicketing: true,
    communityFeed: false,
    events: false,
    marketplace: false,
    polls: true,
    elections: false,
    surveys: true,
    amenities: true,
    documents: true,
    certificates: true,
    directory: true,
    committee: true,
    finances: true,
    household: true,
    familyMembers: true,
    pets: false,
    emergencyProfile: true,
    tenancies: true,
    moveRequests: true,
    renovationPermits: true,
    ownershipTransfer: true,
    vehicles: true,
    parkingWaitlist: false,
    assistant: false,
  },
  finance: { visible: true, level: 'BALANCE' },
  settings: {
    allowPartialPayments: true,
    allowAdvancePayments: true,
    deliveryDefault: 'ASK_RESIDENT',
    groundFloorLabel: 'G',
    areaDisplayUnit: 'SQFT',
    committeeVisible: true,
  },
  i18n: { uiLocales: ['en-IN', 'hi-IN', 'mr-IN', 'gu-IN'], resolvedLocale: 'en-IN' },
  push: { available: true, vapidKeyPath: '/api/v1/public/push/vapid-public-key' },
  emergencyNumbers: { national: '112', police: '100', fire: '101', ambulance: '102' },
  limits: { ticketPhotosMax: 5, ticketPhotoMaxMb: 25, visitorPassMaxEntries: 20 },
  attention: [{ societyId: 2, societyName: 'Green Park CHS', unread: 4, pendingVisitors: 0 }],
  banner: null,
  ...over,
});

export const preferencesRaw = (over: Record<string, unknown> = {}) => ({
  language: null,
  effectiveLanguage: 'en-IN',
  themeMode: 'SYSTEM',
  textSize: 'NORMAL',
  highContrast: false,
  simpleMode: false,
  defaultUnitBySociety: { '1': 51 },
  homeLayout: { cardOrder: null, hiddenCards: [], quickActions: null },
  dismissedTips: ['addVehicle'],
  lastSeenVersions: { whatsNew: '2026.10' },
  lastHomeSeenAt: '2026-10-29T18:20:00.000Z',
  onboardingCompletedAt: null,
  pushPromptSnoozedUntil: null,
  version: 6,
  ...over,
});

export const unitRaw = (over: Record<string, unknown> = {}) => ({
  unitId: 51,
  label: 'B-1204',
  buildingName: 'Tower B',
  relation: 'OWNER',
  isDefault: true,
  outstandingPaise: 680900,
  overduePaise: 0,
  pendingVisitors: 1,
  ...over,
});

/** The 8.5 example: an owner of B-1204 and a tenant of A-0301. */
export const unitsRaw = (
  units: unknown[] = [
    unitRaw(),
    unitRaw({
      unitId: 77,
      label: 'A-0301',
      buildingName: 'Tower A',
      relation: 'TENANT',
      isDefault: false,
      outstandingPaise: null,
      overduePaise: null,
      pendingVisitors: 0,
    }),
  ],
) => ({
  defaultUnitId: 51,
  units,
});

/** The 8.1 example, every card; `cards` overrides single cards. */
export const homeRaw = (cards: Record<string, unknown> = {}, unitId = 51) => ({
  unitId,
  generatedAt: '2026-10-30T04:12:09.114Z',
  cards: {
    header: {
      status: 'OK',
      greetingName: 'Priya',
      unitLabel: 'B-1204',
      relation: 'OWNER',
      unreadNotifications: 3,
      pendingVisitorApprovals: 1,
      activeEmergency: null,
      activeSos: null,
    },
    dues: {
      status: 'OK',
      outstandingPaise: 680900,
      overduePaise: 0,
      nextDueDate: '2026-11-10',
      openInvoiceCount: 1,
      advanceBalancePaise: 0,
      gatewayReady: true,
      payEnabled: true,
      rebateNote: 'Rebate applies if paid by 5 Nov',
      optionalCollections: [{ id: 2201, title: 'Ganesh Utsav 2026', suggestedPaise: 110000 }],
    },
    snapshot: {
      status: 'OK',
      balance: {
        level: 'BALANCE',
        totalPaise: 124730900,
        inBankPaise: 119000000,
        clearingPaise: 5230900,
        cashPaise: 500000,
        changedAt: '2026-10-30T03:44:00.000Z',
      },
      collections: [
        {
          id: 41,
          title: 'Ganesh Utsav 2026',
          collectedPaise: 14160000,
          targetPaise: 26400000,
          pct: 54,
          contributorFlats: 128,
          totalFlats: 240,
          myStatus: 'NOT_PAID',
        },
      ],
      buildingIssuesOpen: 1,
    },
    visitors: {
      status: 'OK',
      pending: [
        {
          entryId: 9012,
          name: 'Ramesh Kumar',
          purpose: 'Guest',
          gateName: 'Gate 1',
          expiresAt: '2026-10-30T04:15:00.000Z',
          hasPhoto: true,
        },
      ],
      today: [{ entryId: 9001, name: 'Sunita (cook)', status: 'INSIDE' }],
      parcelsAtGate: 0,
    },
    notices: {
      status: 'OK',
      unreadCount: 2,
      pinned: null,
      items: [
        {
          id: 311,
          title: 'Water cut Tower A, Sat 10am to 2pm',
          category: 'MAINTENANCE',
          isImportant: false,
          ackRequired: false,
          isRead: false,
          publishedAt: '2026-10-30T02:10:00.000Z',
        },
      ],
    },
    issues: {
      status: 'OK',
      myOpenTickets: 0,
      building: [
        {
          ticketId: 508,
          title: 'Lift 2, Tower B stopped',
          status: 'IN_PROGRESS',
          priority: 'URGENT',
          reportedAt: '2026-10-30T03:32:00.000Z',
        },
      ],
    },
    upcoming: { status: 'EMPTY', items: [] },
    dailyHelp: { status: 'HIDDEN', reason: 'NOT_IN_PLAN' },
    actions: { status: 'OK', openPolls: 1, openSurveys: 0, ackRequiredNotices: 0, myRequestsWaiting: 0 },
    tips: {
      status: 'OK',
      items: [{ key: 'installApp', titleKey: 'tips.installApp.title', deepLink: '/profile/install' }],
    },
    committee: { status: 'HIDDEN', reason: 'NO_PERMISSION' },
    layout: {
      status: 'OK',
      simpleMode: false,
      cardOrder: [
        'header',
        'dues',
        'visitors',
        'snapshot',
        'issues',
        'notices',
        'actions',
        'upcoming',
        'dailyHelp',
        'tips',
        'committee',
      ],
      hiddenCards: [],
      quickActions: [
        'PAY',
        'INVITE_GUEST',
        'RAISE_COMPLAINT',
        'REPORT_BUILDING_ISSUE',
        'BOOK_AMENITY',
        'NOTICES',
        'GATE_PASS',
      ],
    },
    ...cards,
  },
});

export const searchRaw = () => ({
  q: 'lift',
  results: [
    {
      type: 'NOTICE',
      id: 290,
      title: 'Lift maintenance schedule',
      subtitle: '12 Oct 2026',
      deepLink: '/community/notices/290',
    },
    {
      type: 'TICKET',
      id: 508,
      title: 'Lift 2, Tower B stopped',
      subtitle: 'In progress',
      deepLink: '/help/issues/508',
    },
    {
      type: 'DOCUMENT',
      id: 44,
      title: 'Lift AMC 2026',
      subtitle: null,
      deepLink: '/community/documents?doc=44',
    },
  ],
  skipped: ['AMENITY'],
});

export const dataExportRaw = (over: Record<string, unknown> = {}) => ({
  status: 'READY',
  requestedAt: '2026-10-30T04:20:00.000Z',
  readyAt: '2026-10-30T04:23:41.000Z',
  expiresAt: '2026-11-06T04:23:41.000Z',
  canRequestAfter: '2026-10-31T04:20:00.000Z',
  sizeBytes: 483211,
  error: null,
  ...over,
});

/** Routes the shell calls on every screen; spread into `mockApi({...shellRoutes(), ...})`. */
export const shellRoutes = (
  config: Record<string, unknown> = appConfigRaw(),
  units: Record<string, unknown> = unitsRaw(),
) => ({
  'GET /me/app-config': ok(config),
  'GET /me/preferences': ok(preferencesRaw()),
  'GET /me/units': ok(units),
  'PUT /me/active-unit': ok({ defaultUnitId: 77 }),
  'GET /notifications/unread-count': ok({ count: 3 }),
  'GET /auth/apps': ok({ current: 'RESIDENT', available: [] }),
});
