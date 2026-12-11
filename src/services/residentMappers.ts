/**
 * Module 25 mappers: raw answers of the resident BFF (spec 25 section 8; BE contract `src/modules/resident/README.md` on
 * `tmp/25-be`) → `@/types/resident`. They tolerate the usual variants (0/1 switches, JSON columns as text, numbers as
 * strings, a missing optional block) so a screen never reads a raw field. Fix a field name here, never in a screen.
 */
import { DEFAULT_LOCALE, isUiLocale, type UiLocale } from '@/lib/i18n/locale';
import type {
  AppBanner,
  AppConfig,
  AppFeatures,
  AttentionSociety,
  CardStatus,
  DataExport,
  DataExportDownload,
  DataExportStatus,
  HomeCard,
  HomeCardKey,
  HomeCards,
  HomeData,
  HomeLayoutPref,
  MyUnit,
  MyUnits,
  Preferences,
  QuickActionKey,
  SearchResult,
  SearchResults,
  SearchType,
  SeenVersionKey,
  TabKey,
  TextSize,
  ThemeMode,
  TipKey,
  UnitRelation,
} from '@/types/resident';
import {
  APP_FEATURE_KEYS,
  HOME_CARD_KEYS,
  QUICK_ACTION_KEYS,
  SEARCH_TYPES,
  SEEN_VERSION_KEYS,
  TAB_KEYS,
  TIP_KEYS,
  UNIT_RELATIONS,
} from '@/types/resident';
import { json, record, strList } from './reportsMappers';
import { arr, bool, num, numOrNull, obj, str, strOrNull } from './visitorsMappers';

type Obj = Record<string, unknown>;
const oneOf = <T extends string>(v: unknown, list: readonly T[], d: T): T => {
  const s = str(v).toUpperCase();
  return (list as readonly string[]).includes(s) ? (s as T) : d;
};
const keysIn = <T extends string>(v: unknown, list: readonly T[]): T[] =>
  strList(v).filter((k): k is T => (list as readonly string[]).includes(k));
const idOf = (v: unknown): number | null => {
  const n = numOrNull(v);
  return n !== null && Number.isInteger(n) && n > 0 ? n : null;
};

export const mapRelation = (v: unknown): UnitRelation => {
  const s = str(v).toUpperCase().replace(/[- ]/g, '_');
  if (s === 'COOWNER') return 'CO_OWNER';
  if (s === 'FAMILY_MEMBER' || s === 'MEMBER') return 'FAMILY';
  return (UNIT_RELATIONS as string[]).includes(s) ? (s as UnitRelation) : 'FAMILY';
};
const locale = (v: unknown, d: UiLocale = DEFAULT_LOCALE): UiLocale => (isUiLocale(v) ? v : d);

// ---------------------------------------------------------------- 8.2 app-config

function mapFeatures(v: unknown): AppFeatures {
  const o = record(v);
  const out: AppFeatures = {};
  for (const k of APP_FEATURE_KEYS) if (k in o) out[k] = bool(o[k]);
  return out;
}

function mapTabs(v: unknown): AppConfig['tabs'] {
  const list = arr(v);
  // `[{ key, visible }]` or a plain list of visible keys
  return list
    .map(t =>
      typeof t === 'string'
        ? { key: t.toUpperCase() as TabKey, visible: true }
        : {
            key: str(obj(t).key).toUpperCase() as TabKey,
            visible: obj(t).visible === undefined ? true : bool(obj(t).visible),
          },
    )
    .filter(t => TAB_KEYS.includes(t.key));
}

const mapAttention = (raw: unknown): AttentionSociety => {
  const a = obj(raw);
  return {
    societyId: num(a.societyId),
    societyName: str(a.societyName),
    unread: num(a.unread),
    pendingVisitors: num(a.pendingVisitors),
  };
};

function mapBanner(v: unknown, status: string | null): AppBanner | null {
  const b = obj(v);
  const kind = str(b.kind).toUpperCase() || (status === 'CLOSED' || status === 'SUSPENDED' ? status : '');
  if (kind === 'CLOSED') return { kind: 'CLOSED', textKey: 'banner.closed' };
  if (kind === 'SUSPENDED') return { kind: 'SUSPENDED', textKey: 'banner.suspended' };
  return null;
}

export function mapAppConfig(raw: unknown): AppConfig {
  const d = obj(raw);
  const c = obj(d.client);
  const s = d.society ? obj(d.society) : null;
  const fin = obj(d.finance);
  const set = obj(d.settings);
  const i18n = obj(d.i18n);
  const push = obj(d.push);
  const em = obj(d.emergencyNumbers);
  const lim = obj(d.limits);
  const hours = s ? obj(s.officeHours) : {};
  const brand = s && s.branding ? obj(s.branding) : null;
  const society = s
    ? {
        id: num(s.id),
        name: str(s.name),
        city: strOrNull(s.city),
        status: str(s.status, 'ACTIVE').toUpperCase(),
        timezone: str(s.timezone, 'Asia/Kolkata'),
        locale: strOrNull(s.locale),
        logoUrl: strOrNull(s.logoUrl),
        contactPhone: strOrNull(s.contactPhone),
        contactEmail: strOrNull(s.contactEmail),
        officeHours: hours.open || hours.close ? { open: str(hours.open), close: str(hours.close) } : null,
        branding: brand
          ? { primaryHex: strOrNull(brand.primaryHex), logoUrl: strOrNull(brand.logoUrl) }
          : null,
      }
    : null;
  const uiLocales = strList(i18n.uiLocales).filter(isUiLocale);
  return {
    client: {
      minVersion: strOrNull(c.minVersion),
      latestVersion: strOrNull(c.latestVersion),
      reloadRequired: bool(c.reloadRequired),
    },
    serverTime: strOrNull(d.serverTime),
    society,
    units: arr(d.units).map(u => {
      const o = obj(u);
      return {
        unitId: num(o.unitId ?? o.id),
        label: str(o.label ?? o.unitLabel),
        relation: mapRelation(o.relation),
      };
    }),
    tabs: mapTabs(d.tabs),
    features: mapFeatures(d.features),
    finance: {
      visible: bool(fin.visible),
      level: fin.level === 'FULL' || fin.level === 'BALANCE' ? fin.level : null,
    },
    settings: {
      allowPartialPayments: bool(set.allowPartialPayments),
      allowAdvancePayments: bool(set.allowAdvancePayments),
      deliveryDefault: strOrNull(set.deliveryDefault),
      groundFloorLabel: strOrNull(set.groundFloorLabel),
      areaDisplayUnit: strOrNull(set.areaDisplayUnit),
      committeeVisible: set.committeeVisible === undefined ? true : bool(set.committeeVisible),
    },
    i18n: {
      uiLocales: uiLocales.length ? uiLocales : ['en-IN', 'hi-IN', 'mr-IN', 'gu-IN'],
      resolvedLocale: locale(i18n.resolvedLocale),
    },
    push: { available: bool(push.available), vapidKeyPath: strOrNull(push.vapidKeyPath) },
    emergencyNumbers: {
      national: str(em.national, '112'),
      police: str(em.police, '100'),
      fire: str(em.fire, '101'),
      ambulance: str(em.ambulance, '102'),
    },
    limits: {
      ticketPhotosMax: num(lim.ticketPhotosMax, 5),
      ticketPhotoMaxMb: num(lim.ticketPhotoMaxMb, 25),
      visitorPassMaxEntries: num(lim.visitorPassMaxEntries, 20),
    },
    attention: arr(d.attention)
      .map(mapAttention)
      .filter(a => a.societyId > 0),
    banner: mapBanner(d.banner, society?.status ?? null),
  };
}

// ---------------------------------------------------------------- 8.3 preferences

function mapLayout(v: unknown): HomeLayoutPref {
  const o = record(v);
  return {
    cardOrder: o.cardOrder == null ? null : keysIn<HomeCardKey>(o.cardOrder, HOME_CARD_KEYS),
    hiddenCards: keysIn<HomeCardKey>(o.hiddenCards, HOME_CARD_KEYS),
    quickActions: o.quickActions == null ? null : keysIn<QuickActionKey>(o.quickActions, QUICK_ACTION_KEYS),
  };
}

function mapDefaultUnits(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, u] of Object.entries(record(v))) {
    const id = idOf(u);
    if (/^\d+$/.test(k) && id) out[k] = id;
  }
  return out;
}

export function mapPreferences(raw: unknown): Preferences {
  const d = obj(raw);
  const seen = record(d.lastSeenVersions);
  const lastSeenVersions: Preferences['lastSeenVersions'] = {};
  for (const k of SEEN_VERSION_KEYS)
    if (typeof seen[k] === 'string') lastSeenVersions[k as SeenVersionKey] = seen[k] as string;
  const language = isUiLocale(d.language) ? d.language : null;
  return {
    language,
    effectiveLanguage: locale(d.effectiveLanguage, language ?? DEFAULT_LOCALE),
    themeMode: oneOf<ThemeMode>(d.themeMode, ['SYSTEM', 'LIGHT', 'DARK'], 'SYSTEM'),
    textSize: oneOf<TextSize>(d.textSize, ['NORMAL', 'LARGE', 'XLARGE'], 'NORMAL'),
    highContrast: bool(d.highContrast),
    simpleMode: bool(d.simpleMode),
    defaultUnitBySociety: mapDefaultUnits(d.defaultUnitBySociety),
    homeLayout: mapLayout(d.homeLayout),
    dismissedTips: keysIn<TipKey>(json(d.dismissedTips) ?? [], TIP_KEYS),
    lastSeenVersions,
    lastHomeSeenAt: strOrNull(d.lastHomeSeenAt),
    onboardingCompletedAt: strOrNull(d.onboardingCompletedAt),
    pushPromptSnoozedUntil: strOrNull(d.pushPromptSnoozedUntil),
    version: num(d.version, 1),
  };
}

// ---------------------------------------------------------------- 8.5 units

export function mapUnit(raw: unknown): MyUnit {
  const o = obj(raw);
  return {
    unitId: num(o.unitId ?? o.id),
    label: str(o.label ?? o.unitLabel),
    buildingName: strOrNull(o.buildingName ?? o.building),
    relation: mapRelation(o.relation),
    isDefault: bool(o.isDefault),
    outstandingPaise: numOrNull(o.outstandingPaise),
    overduePaise: numOrNull(o.overduePaise),
    pendingVisitors: num(o.pendingVisitors),
  };
}

export function mapUnits(raw: unknown): MyUnits {
  const d = obj(raw);
  const units = (Array.isArray(raw) ? raw : arr(d.units)).map(mapUnit).filter(u => u.unitId > 0);
  const defaultUnitId = idOf(d.defaultUnitId) ?? units.find(u => u.isDefault)?.unitId ?? null;
  return { defaultUnitId, units };
}

/** 8.6 `{ defaultUnitId }`. */
export const mapActiveUnit = (raw: unknown): number | null => idOf(obj(raw).defaultUnitId ?? obj(raw).unitId);

// ---------------------------------------------------------------- 8.1 home

/**
 * One card: `status` decides the shape. Card bodies are passed through with numbers coerced by the part that renders
 * them (Home, part a); this keeps the HIDDEN / EMPTY / OK / ERROR contract here.
 */
export function mapCard<T>(raw: unknown, body: (o: Obj) => T): HomeCard<T> {
  const o = obj(raw);
  const status = str(o.status).toUpperCase() as CardStatus;
  if (status === 'HIDDEN') {
    const reason = str(o.reason).toUpperCase();
    return {
      status: 'HIDDEN',
      reason: (['NO_PERMISSION', 'NOT_IN_PLAN', 'SETTING_OFF', 'NOT_APPLICABLE'].includes(reason)
        ? reason
        : 'NOT_APPLICABLE') as 'NO_PERMISSION',
    };
  }
  if (status === 'OK' || status === 'EMPTY') return { status, ...body(o) };
  return { status: 'ERROR', code: str(o.code, 'UPSTREAM_ERROR') };
}

const n0 = (v: unknown) => num(v);
const list = <T>(v: unknown, f: (o: Obj) => T): T[] => arr(v).map(x => f(obj(x)));

export const CARD_BODIES = {
  header: (o: Obj) => ({
    greetingName: str(o.greetingName),
    unitLabel: strOrNull(o.unitLabel),
    relation: o.relation ? mapRelation(o.relation) : null,
    unreadNotifications: n0(o.unreadNotifications),
    pendingVisitorApprovals: n0(o.pendingVisitorApprovals),
    activeEmergency: o.activeEmergency
      ? {
          id: num(obj(o.activeEmergency).id),
          type: str(obj(o.activeEmergency).type),
          title: str(obj(o.activeEmergency).title),
        }
      : null,
    activeSos: o.activeSos ? { id: num(obj(o.activeSos).id), status: str(obj(o.activeSos).status) } : null,
  }),
  dues: (o: Obj) => ({
    outstandingPaise: n0(o.outstandingPaise),
    overduePaise: n0(o.overduePaise),
    nextDueDate: strOrNull(o.nextDueDate),
    openInvoiceCount: n0(o.openInvoiceCount),
    advanceBalancePaise: n0(o.advanceBalancePaise),
    optionalCollections: list(o.optionalCollections, c => ({
      id: num(c.id),
      title: str(c.title),
      suggestedPaise: numOrNull(c.suggestedPaise),
    })),
    rebateNote: strOrNull(o.rebateNote),
    gatewayReady: bool(o.gatewayReady),
    payEnabled: bool(o.payEnabled),
  }),
  snapshot: (o: Obj) => {
    const b = o.balance ? obj(o.balance) : null;
    return {
      balance: b
        ? {
            level: (b.level === 'FULL' ? 'FULL' : 'BALANCE') as 'FULL' | 'BALANCE',
            totalPaise: n0(b.totalPaise),
            inBankPaise: n0(b.inBankPaise),
            clearingPaise: n0(b.clearingPaise),
            cashPaise: n0(b.cashPaise),
            changedAt: strOrNull(b.changedAt),
          }
        : null,
      collections: list(o.collections, c => ({
        id: num(c.id),
        title: str(c.title),
        collectedPaise: n0(c.collectedPaise),
        targetPaise: numOrNull(c.targetPaise),
        pct: numOrNull(c.pct),
        contributorFlats: n0(c.contributorFlats),
        totalFlats: n0(c.totalFlats),
        myStatus: strOrNull(c.myStatus),
      })),
      buildingIssuesOpen: numOrNull(o.buildingIssuesOpen ?? o.buildingIssues),
    };
  },
  visitors: (o: Obj) => ({
    pending: list(o.pending, p => ({
      entryId: num(p.entryId),
      name: str(p.name),
      purpose: strOrNull(p.purpose),
      gateName: strOrNull(p.gateName),
      expiresAt: strOrNull(p.expiresAt),
      hasPhoto: bool(p.hasPhoto),
    })),
    today: list(o.today, p => ({ entryId: num(p.entryId), name: str(p.name), status: str(p.status) })),
    parcelsAtGate: n0(o.parcelsAtGate),
  }),
  notices: (o: Obj) => ({
    items: list(o.items, n => ({
      id: num(n.id),
      title: str(n.title),
      category: strOrNull(n.category),
      isImportant: bool(n.isImportant),
      ackRequired: bool(n.ackRequired),
      isRead: bool(n.isRead),
      publishedAt: strOrNull(n.publishedAt),
    })),
    unreadCount: n0(o.unreadCount),
    pinned: idOf(o.pinned),
  }),
  issues: (o: Obj) => ({
    building: list(o.building, b => ({
      ticketId: num(b.ticketId),
      title: str(b.title),
      status: str(b.status),
      priority: strOrNull(b.priority),
      reportedAt: strOrNull(b.reportedAt),
    })),
    myOpenTickets: n0(o.myOpenTickets),
  }),
  upcoming: (o: Obj) => ({
    items: list(o.items, i => ({
      type: str(i.type).toUpperCase(),
      id: num(i.id),
      title: str(i.title),
      startsAt: str(i.startsAt),
      status: strOrNull(i.status),
    })),
  }),
  dailyHelp: (o: Obj) => ({
    items: list(o.items, i => ({
      linkId: num(i.linkId),
      name: str(i.name),
      helpType: strOrNull(i.helpType),
      todayState: strOrNull(i.todayState),
    })),
  }),
  actions: (o: Obj) => ({
    openPolls: n0(o.openPolls),
    openSurveys: n0(o.openSurveys),
    ackRequiredNotices: n0(o.ackRequiredNotices),
    myRequestsWaiting: n0(o.myRequestsWaiting),
  }),
  tips: (o: Obj) => ({
    items: list(o.items, i => ({
      key: str(i.key),
      titleKey: str(i.titleKey),
      deepLink: strOrNull(i.deepLink),
    })),
  }),
  committee: (o: Obj) => ({
    pendingApprovals: n0(o.pendingApprovals),
    adminAppUrl: strOrNull(o.adminAppUrl),
  }),
  layout: (o: Obj) => ({
    cardOrder: keysIn<HomeCardKey>(o.cardOrder, HOME_CARD_KEYS),
    hiddenCards: keysIn<HomeCardKey>(o.hiddenCards, HOME_CARD_KEYS),
    quickActions: keysIn<QuickActionKey>(o.quickActions, QUICK_ACTION_KEYS),
    simpleMode: bool(o.simpleMode),
  }),
} satisfies Record<HomeCardKey, (o: Obj) => unknown>;

export function mapHome(raw: unknown): HomeData {
  const d = obj(raw);
  const c = obj(d.cards);
  const cards: HomeCards = {};
  for (const k of HOME_CARD_KEYS) {
    if (!(k in c)) continue;
    // each key keeps its own body type
    (cards as Record<string, unknown>)[k] = mapCard(c[k], CARD_BODIES[k] as (o: Obj) => unknown);
  }
  return { unitId: idOf(d.unitId), generatedAt: strOrNull(d.generatedAt), cards };
}

// ---------------------------------------------------------------- 8.7 search

export function mapSearch(raw: unknown): SearchResults {
  const d = obj(raw);
  return {
    q: str(d.q),
    results: arr(d.results)
      // a type this client does not know is dropped, not shown under a wrong heading
      .filter(r => SEARCH_TYPES.includes(str(obj(r).type).toUpperCase() as SearchType))
      .map((r): SearchResult => {
        const o = obj(r);
        return {
          type: str(o.type).toUpperCase() as SearchType,
          id: num(o.id),
          title: str(o.title),
          subtitle: strOrNull(o.subtitle),
          deepLink: strOrNull(o.deepLink),
        };
      }),
    skipped: keysIn<SearchType>(d.skipped, SEARCH_TYPES),
  };
}

// ---------------------------------------------------------------- 8.8 - 8.10 data export

export function mapDataExport(raw: unknown): DataExport {
  const d = obj(raw);
  return {
    status: oneOf<DataExportStatus>(
      d.status,
      ['NONE', 'QUEUED', 'RUNNING', 'READY', 'FAILED', 'EXPIRED'],
      'NONE',
    ),
    requestedAt: strOrNull(d.requestedAt),
    readyAt: strOrNull(d.readyAt),
    expiresAt: strOrNull(d.expiresAt),
    canRequestAfter: strOrNull(d.canRequestAfter),
    sizeBytes: numOrNull(d.sizeBytes),
    error: strOrNull(d.error),
  };
}

export function mapDataExportDownload(raw: unknown): DataExportDownload {
  const d = obj(raw);
  return {
    url: str(d.url),
    expiresAt: strOrNull(d.expiresAt),
    fileName: strOrNull(d.fileName),
    sizeBytes: numOrNull(d.sizeBytes),
  };
}
