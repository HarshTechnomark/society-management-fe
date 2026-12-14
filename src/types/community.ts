/**
 * Module 26 (Community) types: the shapes screens read, mapped from the API by `src/services/community/mappers.ts`.
 * Source: spec 26 section 8 (shapes) and the BE README RESPONSE CONTRACT (`src/modules/community/README.md` on
 * `tmp/26-prep-be`). Field names follow the API; money is paise (integers); timestamps ISO 8601 UTC; dates `YYYY-MM-DD`.
 */

// ---------------------------------------------------------------- enums (spec 7, 8)

export const POST_CATEGORIES = ['GENERAL', 'RECOMMENDATION', 'SAFETY_ALERT', 'CELEBRATION'] as const;
export type PostCategory = (typeof POST_CATEGORIES)[number];

export const POST_STATUSES = ['PUBLISHED', 'PENDING_REVIEW', 'HIDDEN', 'REMOVED', 'DELETED'] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

export type PostKind = 'POST' | 'EVENT_PHOTO';

export const REACTIONS = ['LIKE', 'LOVE', 'CELEBRATE', 'THANKS', 'SUPPORT'] as const;
export type Reaction = (typeof REACTIONS)[number];

export const REPORT_REASONS = [
  'SPAM',
  'ABUSE',
  'HARASSMENT',
  'SCAM',
  'UNSAFE',
  'PRIVACY',
  'PROHIBITED_ITEM',
  'MISLEADING',
  'OTHER',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
/** Sanctions also take REPEAT_VIOLATION (spec 8.12). */
export type SanctionReason = ReportReason | 'REPEAT_VIOLATION';

export const REPORT_TARGETS = ['POST', 'COMMENT', 'LISTING', 'LOST_FOUND', 'USER'] as const;
export type ReportTargetType = (typeof REPORT_TARGETS)[number];

/** LOST_FOUND: a society-word hit is created HIDDEN and listed as pending (BE README D7). */
export type PendingTargetType = 'POST' | 'COMMENT' | 'LISTING' | 'GROUP' | 'EVENT' | 'LOST_FOUND';

/** Path segment of `/community/moderation/:targetType/:id/:action` (spec 8.11). */
export type ModerationPathType = 'posts' | 'comments' | 'listings' | 'lost-found' | 'groups';
export type ModerationAction =
  | 'hide'
  | 'restore'
  | 'remove'
  | 'approve'
  | 'reject'
  | 'pin'
  | 'unpin'
  | 'lock-comments'
  | 'unlock-comments';

export type FilterFlag = 'PHONE_MASKED' | 'WORD_HELD' | string;

/** NO_PERMISSION, NO_UNIT, POSTING_RESTRICTED make `canWrite` false; ROLE_NOT_ALLOWED keeps it true with `canStartPosts` false (D5). */
export type WriteBlockedReason = 'NO_PERMISSION' | 'NO_UNIT' | 'ROLE_NOT_ALLOWED' | 'POSTING_RESTRICTED';
export type ApprovalMode = 'OFF' | 'FIRST_POSTS' | 'ALL';

export const EVENT_CATEGORIES = [
  'FESTIVAL',
  'CULTURAL',
  'SPORTS',
  'KIDS',
  'WELLNESS',
  'MEETUP',
  'WORKSHOP',
  'OTHER',
] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number];
export const EVENT_STATUSES = ['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'CANCELLED', 'COMPLETED'] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];
export type EventView = 'UPCOMING' | 'PAST' | 'MINE' | 'ALL';
export type VenueType = 'LOCATION' | 'BOOKING' | 'CUSTOM';
export type EventAudience = 'ALL' | 'OWNERS' | 'TENANTS' | 'BUILDING' | 'GROUP';
export type FeeMode = 'NONE' | 'COLLECTION' | 'PER_HEAD';
export type RsvpStatus = 'GOING' | 'MAYBE' | 'NOT_GOING' | 'WAITLISTED' | 'CANCELLED';
export type FeeState = 'NONE' | 'BILLED' | 'CREDITED' | 'PAID' | string;

export const LISTING_TYPES = ['SELL', 'BUY', 'FREE'] as const;
export type ListingType = (typeof LISTING_TYPES)[number];
export const LISTING_CATEGORIES = [
  'FURNITURE',
  'ELECTRONICS',
  'APPLIANCES',
  'BOOKS',
  'KIDS',
  'CLOTHING',
  'SPORTS',
  'PLANTS',
  'OTHER',
] as const;
export type ListingCategory = (typeof LISTING_CATEGORIES)[number];
export type ListingStatus =
  'ACTIVE' | 'PENDING_REVIEW' | 'SOLD' | 'EXPIRED' | 'HIDDEN' | 'REMOVED' | 'DELETED';
export type ItemCondition = 'NEW' | 'LIKE_NEW' | 'GOOD' | 'FAIR';
export type ContactMode = 'FLAT_LABEL' | 'CONTACT_REQUEST';

export const GROUP_CATEGORIES = [
  'SPORTS',
  'KIDS',
  'SENIORS',
  'HOBBY',
  'CULTURAL',
  'WELLNESS',
  'PARENTS',
  'OTHER',
] as const;
export type GroupCategory = (typeof GROUP_CATEGORIES)[number];
export type JoinPolicy = 'OPEN' | 'CLOSED';
export type GroupStatus = 'PENDING_REVIEW' | 'ACTIVE' | 'REJECTED' | 'ARCHIVED';
export type MemberRole = 'ADMIN' | 'MEMBER';
export type MemberStatus = 'PENDING' | 'ACTIVE' | 'REJECTED' | 'REMOVED' | 'LEFT';

export type LostFoundKind = 'LOST' | 'FOUND';
export const LOST_FOUND_CATEGORIES = [
  'KEYS',
  'WALLET',
  'PHONE',
  'BAG',
  'DOCUMENTS',
  'PET',
  'JEWELLERY',
  'CLOTHING',
  'TOYS',
  'OTHER',
] as const;
export type LostFoundCategory = (typeof LOST_FOUND_CATEGORIES)[number];
export type LostFoundStatus =
  | 'OPEN'
  | 'CLAIM_PENDING'
  | 'CLAIM_ACCEPTED'
  | 'RETURNED'
  | 'CLOSED'
  | 'EXPIRED'
  | 'HIDDEN'
  | 'REMOVED'
  | 'DELETED';

export type SanctionType = 'WARNING' | 'POSTING_BAN';
export type SanctionStatus = 'ACTIVE' | 'LIFTED' | 'EXPIRED';

// ---------------------------------------------------------------- shared (spec 8.0)

/**
 * BR-26-58, 59 and BE README D9: `displayName` is "First L."; a directory opt-out is "A resident" (+ flat label when labels
 * are on); a user without an ACTIVE membership (or anonymised) is "Former resident" with `former: true` and no flat label.
 * The caller always sees their own name.
 */
export interface Author {
  displayName: string;
  unitLabel: string | null;
  isMe: boolean;
  former: boolean;
  /** BE D18: the author's user id on posts and comments for every viewer (null for "Former resident"); absent elsewhere. */
  userId?: number | null;
}
/** BR-26-60: short-lived signed URL; reload the list after `expiresAt`. */
export interface Photo {
  fileId: number;
  url: string;
  expiresAt: string | null;
}
export interface Page<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
}
export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
}
export interface PageQuery {
  page?: number;
  limit?: number;
}
export interface CursorQuery {
  cursor?: string;
  limit?: number;
}

// ---------------------------------------------------------------- config (8.2)

export interface CommunityLimits {
  postBodyMax: number;
  commentBodyMax: number;
  postPhotosMax: number;
  listingPhotosMax: number;
  lostFoundPhotosMax: number;
  listingExpiryDays: number;
}
export interface CommunityConfig {
  canWrite: boolean;
  writeBlockedReason: WriteBlockedReason | null;
  banEndsAt: string | null;
  canStartPosts: boolean;
  canCreateEvents: boolean;
  eventsNeedApproval: boolean;
  canCreateGroups: boolean;
  groupsNeedApproval: boolean;
  postApprovalMode: ApprovalMode;
  listingApprovalMode: 'OFF' | 'ALL';
  contactRequestsEnabled: boolean;
  photoGalleryEnabled: boolean;
  showFlatLabel: boolean;
  limits: CommunityLimits;
  isModerator: boolean;
  unitIds: number[];
  defaultUnitId: number | null;
}

// ---------------------------------------------------------------- posts, comments, reactions (8.3-8.7)

export interface Post {
  id: number;
  kind: PostKind;
  category: PostCategory;
  groupId: number | null;
  /** Always present: the event of an EVENT_PHOTO post, else null. */
  eventId: number | null;
  author: Author;
  body: string;
  filterFlags: FilterFlag[];
  photos: Photo[];
  status: PostStatus;
  isPinned: boolean;
  commentsLocked: boolean;
  commentCount: number;
  reactionCount: number;
  myReaction: Reaction | null;
  publishedAt: string | null;
  editedAt: string | null;
  version: number;
  /** Only on create (`201`): the post went to review. */
  held?: boolean;
  /** Author only (PATCH `notifyOnComments`). */
  notifyOnComments?: boolean;
  /** Author and `community.posts.view` holders (the author sees "waiting for approval"). */
  statusReason?: string | null;
  /** Only for `community.posts.view` holders (8.5). */
  moderationNote?: string | null;
  openReportCount?: number;
  authorUserId?: number | null;
}
export interface PostListQuery extends CursorQuery {
  scope?: 'FEED' | 'GROUP' | 'MINE';
  groupId?: number;
  category?: PostCategory;
  q?: string;
  /** Admins only. */
  status?: 'PUBLISHED' | 'PENDING_REVIEW' | 'HIDDEN' | 'REMOVED';
}
export interface PostInput {
  body?: string;
  category?: PostCategory;
  groupId?: number;
  unitId?: number;
  photoFileIds?: number[];
}
export interface PostPatch {
  version: number;
  body?: string;
  category?: PostCategory;
  photoFileIds?: number[];
  notifyOnComments?: boolean;
}

export interface Comment {
  id: number;
  postId: number;
  parentCommentId: number | null;
  author: Author | null;
  body: string;
  status: PostStatus;
  filterFlags: FilterFlag[];
  replyCount: number;
  reactionCount: number;
  myReaction: Reaction | null;
  createdAt: string | null;
  /** REMOVED or DELETED parent that still has replies: `{ id, removed: true }` (8.6). */
  removed: boolean;
  replies: Comment[];
}
export interface CommentListQuery extends CursorQuery {
  parentId?: number;
}
export interface CommentInput {
  body: string;
  parentCommentId?: number;
  unitId?: number;
}
export interface ReactionResult {
  reactionCount: number;
  myReaction: Reaction | null;
}

// ---------------------------------------------------------------- reports, blocks (8.8, 8.9)

export interface ReportInput {
  targetType: ReportTargetType;
  targetId: number;
  reasonCode: ReportReason;
  details?: string;
  unitId?: number;
}
export interface ReportResult {
  id: number;
  targetType: ReportTargetType;
  targetId: number;
  status: 'OPEN' | 'UPHELD' | 'DISMISSED';
  targetHidden: boolean;
}
export interface BlockedUser {
  userId: number;
  displayName: string;
  unitLabel: string | null;
  blockedAt: string | null;
}

// ---------------------------------------------------------------- moderation (8.10-8.12, 8.23)

export interface AuthorHistory {
  removed90d: number;
  warnings180d: number;
  activeBan: boolean;
}
export interface ReportGroup {
  targetType: ReportTargetType;
  targetId: number;
  targetUserId: number | null;
  authorName: string;
  unitLabel: string | null;
  reportCount: number;
  distinctFlats: number;
  reasons: Partial<Record<ReportReason, number>>;
  lastReportedAt: string | null;
  targetStatus: string;
  preview: string;
  photoCount: number;
  authorHistory: AuthorHistory;
}
export interface ModerationReportsQuery extends PageQuery {
  targetType?: ReportTargetType;
  reason?: ReportReason;
  sortBy?: 'lastReportedAt' | 'reportCount' | 'createdAt';
}
export interface PendingItem {
  targetType: PendingTargetType;
  targetId: number;
  authorName: string;
  unitLabel: string | null;
  statusReason: string | null;
  preview: string;
  createdAt: string | null;
  /** Events are approved at `/events/:id/approve` (8.10). */
  actionPath: string | null;
}
export interface PendingQuery extends PageQuery {
  targetType?: PendingTargetType;
  sortBy?: 'createdAt';
}
export interface ModerationActionInput {
  note?: string;
  version?: number;
}
export interface ModerationActionResult {
  targetType: ModerationPathType;
  id: number;
  status: string;
  version: number | null;
}
export interface DismissInput {
  targetType: ReportTargetType;
  targetId: number;
  note?: string;
}
export interface DismissResult {
  dismissed: number;
  targetStatus: string;
}
export interface Sanction {
  id: number;
  userId: number;
  displayName: string;
  unitLabel: string | null;
  sanctionType: SanctionType;
  reasonCode: SanctionReason | string;
  note: string | null;
  status: SanctionStatus;
  endsAt: string | null;
  issuedBy: string | null;
  createdAt: string | null;
  liftedAt: string | null;
}
export interface SanctionQuery extends PageQuery {
  userId?: number;
  sanctionType?: SanctionType;
  status?: SanctionStatus;
  sortBy?: 'createdAt' | 'endsAt';
}
export interface SanctionInput {
  userId: number;
  sanctionType: SanctionType;
  reasonCode: SanctionReason;
  note: string;
  endsAt?: string | null;
  sourceReportId?: number;
}
export interface UserModerationHistory {
  userId: number;
  displayName: string;
  unitLabel: string | null;
  removed90d: number;
  warnings180d: number;
  activeBan: { id: number; endsAt: string | null } | null;
  openReportsAgainst: number;
  recentSanctions: Sanction[];
}
export interface AdminSummary {
  openReportTargets: number;
  pendingPosts: number;
  pendingComments: number;
  pendingListings: number;
  pendingGroups: number;
  pendingEvents: number;
  activeBans: number;
  upcomingEvents: number;
  activeListings: number;
  openLostFound: number;
  postsLast7Days: number;
}

// ---------------------------------------------------------------- events (8.13-8.19)

export interface EventVenue {
  type: VenueType;
  locationNodeId: number | null;
  locationName: string | null;
  bookingId: number | null;
  bookingStatus: string | null;
  amenityName: string | null;
  venueText: string | null;
}
export interface EventCollection {
  id: number;
  title: string;
  targetPaise: number | null;
  collectedPaise: number;
  status: string;
}
export interface EventFee {
  mode: FeeMode;
  perHeadPaise: number | null;
  dueDate: string | null;
  collection: EventCollection | null;
}
export interface MyRsvp {
  status: RsvpStatus;
  guestCount: number;
  headCount: number;
  feeState: FeeState;
  feePaise: number;
  waitlistPosition: number | null;
  /** BE integration: module 11 per-head invoice of the caller's RSVP (kept after a cancel or credit); null otherwise. */
  invoiceId?: number | null;
}
export interface RsvpSummary {
  goingHeads: number;
  goingRsvps: number;
  maybe: number;
  waitlistedRsvps: number;
}
export interface CommunityEvent {
  id: number;
  title: string;
  description: string | null;
  category: EventCategory;
  status: EventStatus;
  startAt: string;
  endAt: string;
  venue: EventVenue;
  audience: EventAudience;
  buildingId: number | null;
  groupId: number | null;
  organiser: Author;
  capacity: number | null;
  confirmedHeadCount: number;
  seatsLeft: number | null;
  maxGuestsPerRsvp: number;
  allowWaitlist: boolean;
  rsvpDeadlineAt: string | null;
  fee: EventFee;
  coverPhoto: Photo | null;
  myRsvp: MyRsvp | null;
  galleryOpen: boolean;
  version: number;
  /** Always present; the text only for the organiser and `community.events.view` holders. */
  reviewNote: string | null;
  /** Only for the organiser and `community.events.view` holders (list and detail). */
  rsvpSummary?: RsvpSummary | null;
  /**
   * Detail only (BR-26-41): GOING users, max 100, for the organiser and `community.events.view` holders, and for residents
   * when `showAttendeesToResidents` is on; otherwise null.
   */
  attendees: EventAttendeeName[] | null;
  /** Part b: the cancel reason (spec 7.2 `cancelReason`) when the BE sends it on a CANCELLED event; absent otherwise. */
  cancelReason?: string | null;
}
export interface EventAttendeeName {
  displayName: string;
  unitLabel: string | null;
}
export interface EventListQuery extends PageQuery {
  view?: EventView;
  status?: EventStatus;
  category?: EventCategory;
  groupId?: number;
  from?: string;
  to?: string;
  sortBy?: 'startAt' | 'createdAt';
  sortDir?: 'asc' | 'desc';
}
export interface EventInput {
  title: string;
  description?: string;
  category: EventCategory;
  startAt: string;
  endAt: string;
  venueType: VenueType;
  locationNodeId?: number;
  bookingId?: number;
  venueText?: string;
  audience?: EventAudience;
  buildingId?: number;
  groupId?: number;
  capacity?: number | null;
  maxGuestsPerRsvp?: number;
  allowWaitlist?: boolean;
  rsvpDeadlineAt?: string | null;
  feeMode?: FeeMode;
  collectionId?: number;
  feePerHeadPaise?: number;
  feeDueDate?: string;
  coverFileId?: number | null;
  unitId?: number;
}
export type EventPatch = Partial<Omit<EventInput, 'audience' | 'buildingId' | 'groupId'>> & {
  version: number;
};
export interface RsvpInput {
  status: 'GOING' | 'MAYBE' | 'NOT_GOING';
  guestCount?: number;
  note?: string;
  unitId?: number;
}
export interface RsvpResult {
  eventId: number;
  status: RsvpStatus;
  guestCount: number;
  headCount: number;
  feeState: FeeState;
  feePaise: number;
  invoiceId: number | null;
  waitlistPosition: number | null;
  confirmedHeadCount: number;
  seatsLeft: number | null;
}
export interface Attendee {
  id: number;
  userId: number;
  displayName: string;
  unitLabel: string | null;
  status: RsvpStatus;
  guestCount: number;
  headCount: number;
  note: string | null;
  feeState: FeeState;
  feePaise: number;
  invoiceId: number | null;
  waitlistPosition: number | null;
  respondedAt: string | null;
}
export interface AttendeeQuery extends PageQuery {
  status?: RsvpStatus;
  sortBy?: 'respondedAt' | 'waitlistedAt' | 'unitLabel';
}
export interface EventPhotosInput {
  photoFileIds: number[];
  caption?: string;
}

// ---------------------------------------------------------------- listings (8.20)

export interface Listing {
  id: number;
  listingType: ListingType;
  category: ListingCategory;
  title: string;
  description: string | null;
  pricePaise: number | null;
  isNegotiable: boolean;
  itemCondition: ItemCondition | null;
  photos: Photo[];
  contactMode: ContactMode;
  seller: Author;
  status: ListingStatus;
  publishedAt: string | null;
  expiresAt: string | null;
  renewCount: number;
  /** Owner and admins only. */
  interestCount: number | null;
  disclaimer: string;
  version: number;
  /** Only for the owner and moderators. */
  statusReason?: string | null;
}
export interface ListingListQuery extends PageQuery {
  listingType?: ListingType;
  category?: ListingCategory;
  q?: string;
  mine?: boolean;
  status?: ListingStatus;
  minPricePaise?: number;
  maxPricePaise?: number;
  sortBy?: 'publishedAt' | 'pricePaise';
  sortDir?: 'asc' | 'desc';
}
export interface ListingInput {
  listingType: ListingType;
  category: ListingCategory;
  title: string;
  description?: string;
  pricePaise?: number;
  isNegotiable?: boolean;
  itemCondition?: ItemCondition;
  photoFileIds?: number[];
  contactMode?: ContactMode;
  unitId?: number;
}
export type ListingPatch = Partial<Omit<ListingInput, 'listingType' | 'unitId'>> & { version: number };
export interface InterestInput {
  message: string;
  shareMobile?: boolean;
}

// ---------------------------------------------------------------- groups (8.21)

export interface MyMembership {
  id: number;
  role: MemberRole;
  status: MemberStatus;
  notifyMuted: boolean;
}
export interface Group {
  id: number;
  name: string;
  description: string | null;
  category: GroupCategory;
  joinPolicy: JoinPolicy;
  status: GroupStatus;
  memberCount: number;
  myMembership: MyMembership | null;
  version: number;
  /** Always present; the text only for the creator and `community.posts.view` holders. */
  reviewNote: string | null;
}
export interface GroupListQuery extends PageQuery {
  category?: GroupCategory;
  joinPolicy?: JoinPolicy;
  mine?: boolean;
  q?: string;
  status?: GroupStatus;
  sortBy?: 'name' | 'memberCount' | 'createdAt';
  sortDir?: 'asc' | 'desc';
}
export interface GroupInput {
  name: string;
  description?: string;
  category: GroupCategory;
  joinPolicy?: JoinPolicy;
  unitId?: number;
}
export type GroupPatch = Partial<Omit<GroupInput, 'unitId'>> & { version: number };
export interface GroupMember {
  id: number;
  /** Value only for group admins and moderators, else null. */
  userId: number | null;
  displayName: string;
  unitLabel: string | null;
  role: MemberRole;
  status: MemberStatus;
  /** Value only for group admins and moderators, else null. */
  requestMessage: string | null;
  joinedAt: string | null;
  /** The member's own row only, else null. */
  notifyMuted: boolean | null;
  /** Required in the PATCH and approve / reject / remove bodies (D12). */
  version: number;
}
export interface GroupMemberQuery extends PageQuery {
  status?: MemberStatus;
  sortBy?: 'joinedAt' | 'name';
}
export interface JoinResult {
  membership: { id: number; status: MemberStatus; role: MemberRole };
}

// ---------------------------------------------------------------- lost and found (8.22)

export interface LostFoundItem {
  id: number;
  kind: LostFoundKind;
  category: LostFoundCategory;
  title: string;
  description: string | null;
  happenedOn: string | null;
  locationNodeId: number | null;
  locationName: string | null;
  locationText: string | null;
  heldAtDesk: boolean;
  photos: Photo[];
  status: LostFoundStatus;
  reporter: Author;
  /** Reporter, counterparty and admins only. */
  counterparty: Author | null;
  /** Reporter and moderators, else null. */
  verificationNote: string | null;
  /** The claim message: reporter, counterparty and moderators, else null. */
  claimMessage: string | null;
  expiresAt: string | null;
  version: number;
}
export interface LostFoundListQuery extends PageQuery {
  kind?: LostFoundKind;
  category?: LostFoundCategory;
  status?: LostFoundStatus;
  mine?: boolean;
  q?: string;
  heldAtDesk?: boolean;
  sortBy?: 'createdAt' | 'happenedOn';
}
export interface LostFoundInput {
  kind: LostFoundKind;
  category: LostFoundCategory;
  title: string;
  description?: string;
  verificationNote?: string;
  happenedOn: string;
  locationNodeId?: number;
  locationText?: string;
  heldAtDesk?: boolean;
  photoFileIds?: number[];
  unitId?: number;
}
export type LostFoundPatch = Partial<Omit<LostFoundInput, 'kind' | 'unitId'>> & { version: number };

// ---------------------------------------------------------------- settings (7.11)

/** The `community.*` society settings (module 08 `PATCH /society/settings`), without the prefix. */
export interface CommunitySettings {
  tenantsCanPost: boolean;
  familyCanPost: boolean;
  postApprovalMode: ApprovalMode;
  listingApprovalMode: 'OFF' | 'ALL';
  residentEventsMode: 'OFF' | 'APPROVAL' | 'OPEN';
  groupCreateMode: 'ADMIN_ONLY' | 'APPROVAL' | 'OPEN';
  autoHideReportUnits: number;
  blockedWords: string[];
  maskPhoneNumbers: boolean;
  postsPerHour: number;
  commentsPerHour: number;
  listingsPerDay: number;
  reportsPerDay: number;
  listingExpiryDays: number;
  lostFoundExpiryDays: number;
  eventReminderHours: number;
  eventGalleryDays: number;
  eventChargeHeadKey: string | null;
  showFlatLabel: boolean;
  showAttendeesToResidents: boolean;
}
