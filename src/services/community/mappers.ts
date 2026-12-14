/**
 * Module 26 mappers: raw API answers (spec 26 section 8, BE README RESPONSE CONTRACT) → `@/types/community`. They
 * tolerate the usual variants (0/1 switches, numbers as strings, a missing optional block, JSON text columns) so a
 * screen never reads a raw field. Fix a field name here, never in a screen.
 */
import type { SettingItem } from '@/types/societySetup';
import type {
  AdminSummary,
  Attendee,
  Author,
  BlockedUser,
  Comment,
  CommunityConfig,
  CommunityEvent,
  CommunitySettings,
  CursorPage,
  DismissResult,
  EventFee,
  EventVenue,
  Group,
  GroupMember,
  JoinResult,
  Listing,
  LostFoundItem,
  ModerationActionResult,
  MyRsvp,
  Page,
  PendingItem,
  Photo,
  Post,
  ReactionResult,
  ReportGroup,
  ReportResult,
  RsvpResult,
  Sanction,
  UserModerationHistory,
} from '@/types/community';
import {
  EVENT_CATEGORIES,
  EVENT_STATUSES,
  GROUP_CATEGORIES,
  LISTING_CATEGORIES,
  LISTING_TYPES,
  LOST_FOUND_CATEGORIES,
  POST_CATEGORIES,
  POST_STATUSES,
  REACTIONS,
} from '@/types/community';
import { strList } from '../reportsMappers';
import { arr, bool, num, numOrNull, obj, str, strOrNull } from '../visitorsMappers';

type Obj = Record<string, unknown>;
const oneOf = <T extends string>(v: unknown, list: readonly T[], d: T): T => {
  const s = str(v).toUpperCase();
  return (list as readonly string[]).includes(s) ? (s as T) : d;
};
/** An enum the FE does not list exhaustively: upper-case text, or `d`. */
const code = <T extends string>(v: unknown, d: T): T => (str(v) ? (str(v).toUpperCase() as T) : d);
const id = (v: unknown): number => num(v);
const boolOr = (v: unknown, d: boolean): boolean => (v === undefined || v === null ? d : bool(v));

// ---------------------------------------------------------------- shared

export function mapAuthor(raw: unknown): Author {
  const o = obj(raw);
  const a: Author = {
    displayName: str(o.displayName),
    unitLabel: strOrNull(o.unitLabel),
    isMe: bool(o.isMe),
    former: bool(o.former),
  };
  if ('userId' in o) a.userId = numOrNull(o.userId);
  return a;
}
export const mapAuthorOrNull = (raw: unknown): Author | null =>
  raw && typeof raw === 'object' ? mapAuthor(raw) : null;

export function mapPhoto(raw: unknown): Photo {
  const o = obj(raw);
  return { fileId: id(o.fileId), url: str(o.url), expiresAt: strOrNull(o.expiresAt) };
}
const photos = (v: unknown): Photo[] => arr(v).map(mapPhoto);
const mapPhotoOrNull = (raw: unknown): Photo | null =>
  raw && typeof raw === 'object' ? mapPhoto(raw) : null;

/** `Page<T>` (BE README D1, spec 8.0): `data` = `{ items, page, limit, total }`. */
export function mapPage<T>(data: unknown, map: (raw: unknown) => T): Page<T> {
  const d = obj(data);
  const rows = arr(d.items);
  return {
    items: rows.map(map),
    page: num(d.page, 1),
    limit: num(d.limit, rows.length),
    total: num(d.total, rows.length),
  };
}
/** `CursorPage<T>` (feed, comments, gallery): `data` = `{ items, nextCursor }`. */
export function mapCursor<T>(data: unknown, map: (raw: unknown) => T): CursorPage<T> {
  const d = obj(data);
  return { items: arr(d.items).map(map), nextCursor: strOrNull(d.nextCursor) };
}
/** Bounded list without paging (blocks): `data` = `{ items }`. */
export const mapItems = <T>(data: unknown, map: (raw: unknown) => T): T[] => arr(obj(data).items).map(map);

// ---------------------------------------------------------------- config (8.2)

export function mapConfig(raw: unknown): CommunityConfig {
  const o = obj(raw);
  const l = obj(o.limits);
  const reason = strOrNull(o.writeBlockedReason);
  return {
    canWrite: bool(o.canWrite),
    writeBlockedReason:
      reason === 'NO_PERMISSION' ||
      reason === 'NO_UNIT' ||
      reason === 'ROLE_NOT_ALLOWED' ||
      reason === 'POSTING_RESTRICTED'
        ? reason
        : null,
    banEndsAt: strOrNull(o.banEndsAt),
    canStartPosts: boolOr(o.canStartPosts, bool(o.canWrite)),
    canCreateEvents: bool(o.canCreateEvents),
    eventsNeedApproval: bool(o.eventsNeedApproval),
    canCreateGroups: bool(o.canCreateGroups),
    groupsNeedApproval: bool(o.groupsNeedApproval),
    postApprovalMode: oneOf(o.postApprovalMode, ['OFF', 'FIRST_POSTS', 'ALL'] as const, 'OFF'),
    listingApprovalMode: oneOf(o.listingApprovalMode, ['OFF', 'ALL'] as const, 'OFF'),
    contactRequestsEnabled: bool(o.contactRequestsEnabled),
    photoGalleryEnabled: bool(o.photoGalleryEnabled),
    showFlatLabel: boolOr(o.showFlatLabel, true),
    limits: {
      postBodyMax: num(l.postBodyMax, 2000),
      commentBodyMax: num(l.commentBodyMax, 1000),
      postPhotosMax: num(l.postPhotosMax, 6),
      listingPhotosMax: num(l.listingPhotosMax, 5),
      lostFoundPhotosMax: num(l.lostFoundPhotosMax, 3),
      listingExpiryDays: num(l.listingExpiryDays, 30),
    },
    isModerator: bool(o.isModerator),
    unitIds: arr(o.unitIds)
      .map(id)
      .filter(n => n > 0),
    defaultUnitId: numOrNull(o.defaultUnitId),
  };
}

// ---------------------------------------------------------------- posts, comments (8.3-8.7)

export function mapPost(raw: unknown): Post {
  const o = obj(raw);
  const post: Post = {
    id: id(o.id),
    kind: str(o.kind).toUpperCase() === 'EVENT_PHOTO' ? 'EVENT_PHOTO' : 'POST',
    category: oneOf(o.category, POST_CATEGORIES, 'GENERAL'),
    groupId: numOrNull(o.groupId),
    eventId: numOrNull(o.eventId),
    author: mapAuthor(o.author),
    body: str(o.body),
    filterFlags: strList(o.filterFlags),
    photos: photos(o.photos),
    status: oneOf(o.status, POST_STATUSES, 'PUBLISHED'),
    isPinned: bool(o.isPinned),
    commentsLocked: bool(o.commentsLocked),
    commentCount: num(o.commentCount),
    reactionCount: num(o.reactionCount),
    myReaction: o.myReaction == null ? null : oneOf(o.myReaction, REACTIONS, 'LIKE'),
    publishedAt: strOrNull(o.publishedAt),
    editedAt: strOrNull(o.editedAt),
    version: num(o.version, 1),
  };
  if ('held' in o) post.held = bool(o.held);
  if ('notifyOnComments' in o) post.notifyOnComments = bool(o.notifyOnComments);
  if ('moderationNote' in o) post.moderationNote = strOrNull(o.moderationNote);
  if ('statusReason' in o) post.statusReason = strOrNull(o.statusReason);
  if ('openReportCount' in o) post.openReportCount = num(o.openReportCount);
  if ('authorUserId' in o) post.authorUserId = numOrNull(o.authorUserId);
  return post;
}

export function mapComment(raw: unknown): Comment {
  const o = obj(raw);
  const removed = bool(o.removed);
  return {
    id: id(o.id),
    postId: num(o.postId),
    parentCommentId: numOrNull(o.parentCommentId),
    author: removed ? mapAuthorOrNull(o.author) : mapAuthor(o.author),
    body: str(o.body),
    status: removed ? 'REMOVED' : oneOf(o.status, POST_STATUSES, 'PUBLISHED'),
    filterFlags: strList(o.filterFlags),
    replyCount: num(o.replyCount),
    reactionCount: num(o.reactionCount),
    myReaction: o.myReaction == null ? null : oneOf(o.myReaction, REACTIONS, 'LIKE'),
    createdAt: strOrNull(o.createdAt),
    removed,
    replies: arr(o.replies).map(mapComment),
  };
}

export function mapReaction(raw: unknown): ReactionResult {
  const o = obj(raw);
  return {
    reactionCount: num(o.reactionCount),
    myReaction: o.myReaction == null ? null : oneOf(o.myReaction, REACTIONS, 'LIKE'),
  };
}

// ---------------------------------------------------------------- reports, blocks (8.8, 8.9)

export function mapReportResult(raw: unknown): ReportResult {
  const o = obj(raw);
  return {
    id: id(o.id),
    targetType: code(o.targetType, 'POST'),
    targetId: id(o.targetId),
    status: oneOf(o.status, ['OPEN', 'UPHELD', 'DISMISSED'] as const, 'OPEN'),
    targetHidden: bool(o.targetHidden),
  };
}
export function mapBlocked(raw: unknown): BlockedUser {
  const o = obj(raw);
  return {
    userId: id(o.userId),
    displayName: str(o.displayName),
    unitLabel: strOrNull(o.unitLabel),
    blockedAt: strOrNull(o.blockedAt),
  };
}

// ---------------------------------------------------------------- moderation (8.10-8.12, 8.23)

export function mapReportGroup(raw: unknown): ReportGroup {
  const o = obj(raw);
  const h = obj(o.authorHistory);
  const reasons: Record<string, number> = {};
  for (const [k, v] of Object.entries(obj(o.reasons))) reasons[k.toUpperCase()] = num(v);
  return {
    targetType: code(o.targetType, 'POST'),
    targetId: id(o.targetId),
    targetUserId: numOrNull(o.targetUserId),
    authorName: str(o.authorName),
    unitLabel: strOrNull(o.unitLabel),
    reportCount: num(o.reportCount),
    distinctFlats: num(o.distinctFlats),
    reasons,
    lastReportedAt: strOrNull(o.lastReportedAt),
    targetStatus: str(o.targetStatus),
    preview: str(o.preview),
    photoCount: num(o.photoCount),
    authorHistory: {
      removed90d: num(h.removed90d),
      warnings180d: num(h.warnings180d),
      activeBan: bool(h.activeBan),
    },
  };
}
export function mapPending(raw: unknown): PendingItem {
  const o = obj(raw);
  return {
    targetType: code(o.targetType, 'POST'),
    targetId: id(o.targetId),
    authorName: str(o.authorName),
    unitLabel: strOrNull(o.unitLabel),
    statusReason: strOrNull(o.statusReason),
    preview: str(o.preview),
    createdAt: strOrNull(o.createdAt),
    actionPath: strOrNull(o.actionPath),
  };
}
export function mapModerationResult(raw: unknown): ModerationActionResult {
  const o = obj(raw);
  return {
    targetType: str(o.targetType) as ModerationActionResult['targetType'],
    id: id(o.id),
    status: str(o.status),
    version: numOrNull(o.version),
  };
}
export function mapDismiss(raw: unknown): DismissResult {
  const o = obj(raw);
  return { dismissed: num(o.dismissed), targetStatus: str(o.targetStatus) };
}
export function mapSanction(raw: unknown): Sanction {
  const o = obj(raw);
  const issued = o.issuedBy;
  return {
    id: id(o.id),
    userId: id(o.userId),
    displayName: str(o.displayName),
    unitLabel: strOrNull(o.unitLabel),
    sanctionType: str(o.sanctionType).toUpperCase() === 'POSTING_BAN' ? 'POSTING_BAN' : 'WARNING',
    reasonCode: str(o.reasonCode),
    note: strOrNull(o.note),
    status: oneOf(o.status, ['ACTIVE', 'LIFTED', 'EXPIRED'] as const, 'ACTIVE'),
    endsAt: strOrNull(o.endsAt),
    issuedBy: strOrNull(issued),
    createdAt: strOrNull(o.createdAt),
    liftedAt: strOrNull(o.liftedAt),
  };
}
export function mapUserHistory(raw: unknown): UserModerationHistory {
  const o = obj(raw);
  const ban = obj(o.activeBan);
  return {
    userId: id(o.userId),
    displayName: str(o.displayName),
    unitLabel: strOrNull(o.unitLabel),
    removed90d: num(o.removed90d),
    warnings180d: num(o.warnings180d),
    activeBan: o.activeBan ? { id: id(ban.id), endsAt: strOrNull(ban.endsAt) } : null,
    openReportsAgainst: num(o.openReportsAgainst),
    recentSanctions: arr(o.recentSanctions).map(mapSanction),
  };
}
export function mapSummary(raw: unknown): AdminSummary {
  const o = obj(raw);
  return {
    openReportTargets: num(o.openReportTargets),
    pendingPosts: num(o.pendingPosts),
    pendingComments: num(o.pendingComments),
    pendingListings: num(o.pendingListings),
    pendingGroups: num(o.pendingGroups),
    pendingEvents: num(o.pendingEvents),
    activeBans: num(o.activeBans),
    upcomingEvents: num(o.upcomingEvents),
    activeListings: num(o.activeListings),
    openLostFound: num(o.openLostFound),
    postsLast7Days: num(o.postsLast7Days),
  };
}
/** Waiting approvals across kinds (the Today card and the Moderation header). */
export const pendingTotal = (s: AdminSummary): number =>
  s.pendingPosts + s.pendingComments + s.pendingListings + s.pendingGroups + s.pendingEvents;

// ---------------------------------------------------------------- events (8.13-8.19)

function mapVenue(raw: unknown): EventVenue {
  const o = obj(raw);
  return {
    type: oneOf(o.type, ['LOCATION', 'BOOKING', 'CUSTOM'] as const, 'CUSTOM'),
    locationNodeId: numOrNull(o.locationNodeId),
    locationName: strOrNull(o.locationName),
    bookingId: numOrNull(o.bookingId),
    bookingStatus: strOrNull(o.bookingStatus),
    amenityName: strOrNull(o.amenityName),
    venueText: strOrNull(o.venueText),
  };
}
function mapFee(raw: unknown): EventFee {
  const o = obj(raw);
  const c = o.collection && typeof o.collection === 'object' ? obj(o.collection) : null;
  return {
    mode: oneOf(o.mode, ['NONE', 'COLLECTION', 'PER_HEAD'] as const, 'NONE'),
    perHeadPaise: numOrNull(o.perHeadPaise),
    dueDate: strOrNull(o.dueDate),
    collection: c
      ? {
          id: id(c.id),
          title: str(c.title),
          targetPaise: numOrNull(c.targetPaise),
          collectedPaise: num(c.collectedPaise),
          status: str(c.status),
        }
      : null,
  };
}
function mapMyRsvp(raw: unknown): MyRsvp | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = obj(raw);
  const r: MyRsvp = {
    status: code(o.status, 'GOING'),
    guestCount: num(o.guestCount),
    headCount: num(o.headCount, 1 + num(o.guestCount)),
    feeState: code(o.feeState, 'NONE'),
    feePaise: num(o.feePaise),
    waitlistPosition: numOrNull(o.waitlistPosition),
  };
  if ('invoiceId' in o) r.invoiceId = numOrNull(o.invoiceId);
  return r;
}
export function mapEvent(raw: unknown): CommunityEvent {
  const o = obj(raw);
  const s = o.rsvpSummary && typeof o.rsvpSummary === 'object' ? obj(o.rsvpSummary) : null;
  const ev: CommunityEvent = {
    id: id(o.id),
    title: str(o.title),
    description: strOrNull(o.description),
    category: oneOf(o.category, EVENT_CATEGORIES, 'OTHER'),
    status: oneOf(o.status, EVENT_STATUSES, 'DRAFT'),
    startAt: str(o.startAt),
    endAt: str(o.endAt),
    venue: mapVenue(o.venue),
    audience: oneOf(o.audience, ['ALL', 'OWNERS', 'TENANTS', 'BUILDING', 'GROUP'] as const, 'ALL'),
    buildingId: numOrNull(o.buildingId),
    groupId: numOrNull(o.groupId),
    organiser: mapAuthor(o.organiser),
    capacity: numOrNull(o.capacity),
    confirmedHeadCount: num(o.confirmedHeadCount),
    seatsLeft: numOrNull(o.seatsLeft),
    maxGuestsPerRsvp: num(o.maxGuestsPerRsvp, 4),
    allowWaitlist: boolOr(o.allowWaitlist, true),
    rsvpDeadlineAt: strOrNull(o.rsvpDeadlineAt),
    fee: mapFee(o.fee),
    coverPhoto: mapPhotoOrNull(o.coverPhoto),
    myRsvp: mapMyRsvp(o.myRsvp),
    galleryOpen: bool(o.galleryOpen),
    version: num(o.version, 1),
    reviewNote: strOrNull(o.reviewNote),
    attendees:
      o.attendees == null
        ? null
        : arr(o.attendees).map(a => ({
            displayName: str(obj(a).displayName),
            unitLabel: strOrNull(obj(a).unitLabel),
          })),
  };
  if ('cancelReason' in o) ev.cancelReason = strOrNull(o.cancelReason);
  if (s)
    ev.rsvpSummary = {
      goingHeads: num(s.goingHeads),
      goingRsvps: num(s.goingRsvps),
      maybe: num(s.maybe),
      waitlistedRsvps: num(s.waitlistedRsvps),
    };
  return ev;
}
export function mapRsvpResult(raw: unknown): RsvpResult {
  const o = obj(raw);
  return {
    eventId: id(o.eventId),
    status: code(o.status, 'GOING'),
    guestCount: num(o.guestCount),
    headCount: num(o.headCount),
    feeState: code(o.feeState, 'NONE'),
    feePaise: num(o.feePaise),
    invoiceId: numOrNull(o.invoiceId),
    waitlistPosition: numOrNull(o.waitlistPosition),
    confirmedHeadCount: num(o.confirmedHeadCount),
    seatsLeft: numOrNull(o.seatsLeft),
  };
}
export function mapAttendee(raw: unknown): Attendee {
  const o = obj(raw);
  return {
    id: id(o.id),
    userId: id(o.userId),
    displayName: str(o.displayName),
    unitLabel: strOrNull(o.unitLabel),
    status: code(o.status, 'GOING'),
    guestCount: num(o.guestCount),
    headCount: num(o.headCount),
    note: strOrNull(o.note),
    feeState: code(o.feeState, 'NONE'),
    feePaise: num(o.feePaise),
    invoiceId: numOrNull(o.invoiceId),
    waitlistPosition: numOrNull(o.waitlistPosition),
    respondedAt: strOrNull(o.respondedAt),
  };
}

// ---------------------------------------------------------------- listings (8.20)

export function mapListing(raw: unknown): Listing {
  const o = obj(raw);
  const cond = strOrNull(o.itemCondition);
  return {
    id: id(o.id),
    listingType: oneOf(o.listingType, LISTING_TYPES, 'SELL'),
    category: oneOf(o.category, LISTING_CATEGORIES, 'OTHER'),
    title: str(o.title),
    description: strOrNull(o.description),
    pricePaise: numOrNull(o.pricePaise),
    isNegotiable: bool(o.isNegotiable),
    itemCondition: cond ? oneOf(cond, ['NEW', 'LIKE_NEW', 'GOOD', 'FAIR'] as const, 'GOOD') : null,
    photos: photos(o.photos),
    contactMode: str(o.contactMode).toUpperCase() === 'CONTACT_REQUEST' ? 'CONTACT_REQUEST' : 'FLAT_LABEL',
    seller: mapAuthor(o.seller),
    status: code(o.status, 'ACTIVE'),
    publishedAt: strOrNull(o.publishedAt),
    expiresAt: strOrNull(o.expiresAt),
    renewCount: num(o.renewCount),
    interestCount: numOrNull(o.interestCount),
    disclaimer: str(o.disclaimer),
    version: num(o.version, 1),
    ...('statusReason' in o ? { statusReason: strOrNull(o.statusReason) } : {}),
  };
}

// ---------------------------------------------------------------- groups (8.21)

export function mapGroup(raw: unknown): Group {
  const o = obj(raw);
  const m = o.myMembership && typeof o.myMembership === 'object' ? obj(o.myMembership) : null;
  const g: Group = {
    id: id(o.id),
    name: str(o.name),
    description: strOrNull(o.description),
    category: oneOf(o.category, GROUP_CATEGORIES, 'OTHER'),
    joinPolicy: str(o.joinPolicy).toUpperCase() === 'CLOSED' ? 'CLOSED' : 'OPEN',
    status: oneOf(o.status, ['PENDING_REVIEW', 'ACTIVE', 'REJECTED', 'ARCHIVED'] as const, 'ACTIVE'),
    memberCount: num(o.memberCount),
    myMembership: m
      ? {
          id: id(m.id),
          role: str(m.role).toUpperCase() === 'ADMIN' ? 'ADMIN' : 'MEMBER',
          status: code(m.status, 'ACTIVE'),
          notifyMuted: bool(m.notifyMuted),
        }
      : null,
    version: num(o.version, 1),
    reviewNote: strOrNull(o.reviewNote),
  };
  return g;
}
export function mapMember(raw: unknown): GroupMember {
  const o = obj(raw);
  return {
    id: id(o.id),
    userId: numOrNull(o.userId),
    displayName: str(o.displayName),
    unitLabel: strOrNull(o.unitLabel),
    role: str(o.role).toUpperCase() === 'ADMIN' ? 'ADMIN' : 'MEMBER',
    status: code(o.status, 'ACTIVE'),
    requestMessage: strOrNull(o.requestMessage),
    joinedAt: strOrNull(o.joinedAt),
    notifyMuted: o.notifyMuted == null ? null : bool(o.notifyMuted),
    version: num(o.version, 1),
  };
}
export function mapJoin(raw: unknown): JoinResult {
  const m = obj(obj(raw).membership);
  return {
    membership: {
      id: id(m.id),
      status: code(m.status, 'ACTIVE'),
      role: str(m.role).toUpperCase() === 'ADMIN' ? 'ADMIN' : 'MEMBER',
    },
  };
}

// ---------------------------------------------------------------- lost and found (8.22)

export function mapLostFound(raw: unknown): LostFoundItem {
  const o = obj(raw);
  const item: LostFoundItem = {
    id: id(o.id),
    kind: str(o.kind).toUpperCase() === 'FOUND' ? 'FOUND' : 'LOST',
    category: oneOf(o.category, LOST_FOUND_CATEGORIES, 'OTHER'),
    title: str(o.title),
    description: strOrNull(o.description),
    happenedOn: strOrNull(o.happenedOn),
    locationNodeId: numOrNull(o.locationNodeId),
    locationName: strOrNull(o.locationName),
    locationText: strOrNull(o.locationText),
    heldAtDesk: bool(o.heldAtDesk),
    photos: photos(o.photos),
    status: code(o.status, 'OPEN'),
    reporter: mapAuthor(o.reporter),
    counterparty: mapAuthorOrNull(o.counterparty),
    verificationNote: strOrNull(o.verificationNote),
    claimMessage: strOrNull(o.claimMessage),
    expiresAt: strOrNull(o.expiresAt),
    version: num(o.version, 1),
  };
  return item;
}

// ---------------------------------------------------------------- settings (7.11)

export const COMMUNITY_SETTING_DEFAULTS: CommunitySettings = {
  tenantsCanPost: true,
  familyCanPost: true,
  postApprovalMode: 'OFF',
  listingApprovalMode: 'OFF',
  residentEventsMode: 'APPROVAL',
  groupCreateMode: 'APPROVAL',
  autoHideReportUnits: 3,
  blockedWords: [],
  maskPhoneNumbers: true,
  postsPerHour: 10,
  commentsPerHour: 60,
  listingsPerDay: 5,
  reportsPerDay: 20,
  listingExpiryDays: 30,
  lostFoundExpiryDays: 60,
  eventReminderHours: 24,
  eventGalleryDays: 30,
  eventChargeHeadKey: null,
  showFlatLabel: true,
  showAttendeesToResidents: false,
};

/** The `community.*` rows of `GET /society/settings?namespace=community` as one object (defaults for missing rows). */
export function settingsFromRows(rows: SettingItem[]): CommunitySettings {
  const out: Obj = { ...COMMUNITY_SETTING_DEFAULTS };
  for (const r of rows) {
    const key = r.key.replace(/^community\./, '');
    if (!(key in COMMUNITY_SETTING_DEFAULTS)) continue;
    const d = (COMMUNITY_SETTING_DEFAULTS as unknown as Obj)[key];
    const v = r.value;
    if (typeof d === 'boolean') out[key] = bool(v);
    else if (typeof d === 'number') out[key] = num(v, d);
    else if (Array.isArray(d)) out[key] = strList(v);
    else out[key] = v == null || v === '' ? (key === 'eventChargeHeadKey' ? null : d) : String(v);
  }
  return out as unknown as CommunitySettings;
}
