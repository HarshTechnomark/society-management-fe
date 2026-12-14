/**
 * Module 26 test fixtures: raw API answers in the shapes of spec 26 section 8 (BE README RESPONSE CONTRACT), the plan
 * keys of a Standard / Premium / Starter society and signed-in residents and committee members. Sky Heights demo data.
 */
import { setMe } from '@/lib/auth';
import { entitlementsStore } from '@/lib/entitlements';
import type { Me } from '@/types/auth';
import { sampleMe } from './helpers';

export const COMMUNITY_STANDARD = [
  'community.community_feed',
  'community.moderation_and_safety_layer',
  'community.events_with_rsvp',
  'community.event_ticketing_and_contributions',
  'community.festival_event_with_contributions',
  'community.photo_gallery',
  'community.marketplace_and_classifieds',
  'community.lost_and_found',
  'community.interest_groups_and_clubs',
];
export const COMMUNITY_PREMIUM = [...COMMUNITY_STANDARD, 'community.contact_privacy_relay'];

/** Sets the plan of the active society (`features` = plan keys, `readOnly` = kept readable after a downgrade). */
export function setPlan(features: string[], readOnly: string[] = [], planCode = 'STANDARD') {
  entitlementsStore.set({
    planCode,
    status: 'ACTIVE',
    generation: 1,
    features,
    readOnlyFeatures: readOnly,
    flags: {},
    limits: {},
  });
}

export const RESIDENT_KEYS = ['resident.home.view', 'resident.community.view', 'resident.community.create'];
export const MODERATOR_KEYS = [
  'community.posts.view',
  'community.posts.edit',
  'community.posts.delete',
  'community.posts.approve',
  'community.events.view',
  'community.events.create',
  'community.events.edit',
  'community.events.delete',
];

/** Signs in a resident (RESIDENT app) or an admin (ADMIN app) with `permissions`. */
export function signIn(permissions: string[], app: 'RESIDENT' | 'ADMIN' = 'RESIDENT'): Me {
  const me = sampleMe({ permissions });
  me.session.clientApp = app;
  setMe(me);
  return me;
}

const author = (over: Record<string, unknown> = {}) => ({
  displayName: 'Priya S.',
  unitLabel: 'B-1204',
  isMe: false,
  former: false,
  ...over,
});
const photo = (fileId = 881) => ({
  fileId,
  url: `https://files.example/${fileId}`,
  expiresAt: '2026-12-14T10:05:00.000Z',
});

export const configRaw = (over: Record<string, unknown> = {}) => ({
  canWrite: true,
  writeBlockedReason: null,
  banEndsAt: null,
  canStartPosts: true,
  canCreateEvents: true,
  eventsNeedApproval: true,
  canCreateGroups: true,
  groupsNeedApproval: true,
  postApprovalMode: 'OFF',
  listingApprovalMode: 'OFF',
  contactRequestsEnabled: false,
  photoGalleryEnabled: true,
  showFlatLabel: true,
  limits: {
    postBodyMax: 2000,
    commentBodyMax: 1000,
    postPhotosMax: 6,
    listingPhotosMax: 5,
    lostFoundPhotosMax: 3,
    listingExpiryDays: 30,
  },
  isModerator: false,
  unitIds: [41],
  defaultUnitId: 41,
  ...over,
});

export const postRaw = (over: Record<string, unknown> = {}) => ({
  id: 5012,
  kind: 'POST',
  category: 'RECOMMENDATION',
  groupId: null,
  eventId: null,
  author: author(),
  body: 'Good plumber: Ramesh, call the guard desk for his number.',
  filterFlags: ['PHONE_MASKED'],
  photos: [photo()],
  status: 'PUBLISHED',
  isPinned: false,
  commentsLocked: false,
  commentCount: 3,
  reactionCount: 7,
  myReaction: 'LIKE',
  publishedAt: '2026-12-14T09:12:00.000Z',
  editedAt: null,
  version: 1,
  ...over,
});

export const commentRaw = (over: Record<string, unknown> = {}) => ({
  id: 9001,
  postId: 5012,
  parentCommentId: null,
  author: author({ displayName: 'Arjun M.', unitLabel: 'A-302', isMe: true }),
  body: 'Thanks, saved his number.',
  status: 'PUBLISHED',
  filterFlags: [],
  replyCount: 0,
  reactionCount: 0,
  myReaction: null,
  createdAt: '2026-12-14T09:20:00.000Z',
  removed: false,
  replies: [],
  ...over,
});

export const eventRaw = (over: Record<string, unknown> = {}) => ({
  id: 220,
  title: 'Diwali Get-together',
  category: 'FESTIVAL',
  status: 'PUBLISHED',
  startAt: '2026-12-20T13:30:00.000Z',
  endAt: '2026-12-20T16:30:00.000Z',
  venue: {
    type: 'BOOKING',
    locationNodeId: null,
    locationName: null,
    bookingId: 3301,
    bookingStatus: 'CONFIRMED',
    amenityName: 'Clubhouse',
    venueText: null,
  },
  audience: 'ALL',
  buildingId: null,
  groupId: null,
  organiser: author({ displayName: 'Meera K.', unitLabel: 'C-701' }),
  capacity: 100,
  confirmedHeadCount: 62,
  seatsLeft: 38,
  maxGuestsPerRsvp: 4,
  allowWaitlist: true,
  rsvpDeadlineAt: '2026-12-19T13:30:00.000Z',
  fee: { mode: 'PER_HEAD', perHeadPaise: 25000, dueDate: '2026-12-19', collection: null },
  coverPhoto: null,
  myRsvp: {
    status: 'GOING',
    guestCount: 1,
    headCount: 2,
    feeState: 'BILLED',
    feePaise: 50000,
    waitlistPosition: null,
  },
  galleryOpen: false,
  version: 3,
  reviewNote: null,
  attendees: null,
  ...over,
});

export const listingRaw = (over: Record<string, unknown> = {}) => ({
  id: 4410,
  listingType: 'SELL',
  category: 'FURNITURE',
  title: 'Study table with drawer',
  description: 'Teak finish, 2 years old.',
  pricePaise: 300000,
  isNegotiable: true,
  itemCondition: 'GOOD',
  photos: [photo(912)],
  contactMode: 'FLAT_LABEL',
  seller: author({ displayName: 'Arjun M.', unitLabel: 'A-302' }),
  status: 'ACTIVE',
  publishedAt: '2026-12-10T08:00:00.000Z',
  expiresAt: '2027-01-09T08:00:00.000Z',
  renewCount: 0,
  interestCount: null,
  disclaimer: 'Deals are between neighbours. The society and SocietyApp are not a party to any sale.',
  version: 1,
  ...over,
});

export const groupRaw = (over: Record<string, unknown> = {}) => ({
  id: 18,
  name: 'Terrace Gardeners',
  description: 'Share seeds, tips and weekend plantation drives.',
  category: 'HOBBY',
  joinPolicy: 'CLOSED',
  status: 'ACTIVE',
  memberCount: 23,
  myMembership: { id: 90, role: 'MEMBER', status: 'ACTIVE', notifyMuted: false },
  version: 2,
  reviewNote: null,
  ...over,
});

export const lostFoundRaw = (over: Record<string, unknown> = {}) => ({
  id: 640,
  kind: 'FOUND',
  category: 'KEYS',
  title: 'Bunch of 3 keys with blue tag',
  description: 'Found near the clubhouse gate.',
  happenedOn: '2026-12-12',
  locationNodeId: 12,
  locationName: 'Clubhouse',
  locationText: 'Near the gate',
  heldAtDesk: true,
  photos: [],
  status: 'OPEN',
  reporter: author({ displayName: 'Suresh P.', unitLabel: 'D-104' }),
  counterparty: null,
  verificationNote: null,
  claimMessage: null,
  expiresAt: '2027-02-10T00:00:00.000Z',
  version: 1,
  ...over,
});

export const reportGroupRaw = (over: Record<string, unknown> = {}) => ({
  targetType: 'POST',
  targetId: 5012,
  targetUserId: 412,
  authorName: 'Priya S.',
  unitLabel: 'B-1204',
  reportCount: 3,
  distinctFlats: 3,
  reasons: { SPAM: 2, SCAM: 1 },
  lastReportedAt: '2026-12-14T08:00:00.000Z',
  targetStatus: 'HIDDEN',
  preview: 'Earn money from home, call now',
  photoCount: 0,
  authorHistory: { removed90d: 1, warnings180d: 0, activeBan: false },
  ...over,
});

export const pendingRaw = (over: Record<string, unknown> = {}) => ({
  targetType: 'EVENT',
  targetId: 221,
  authorName: 'Sai R.',
  unitLabel: 'A-101',
  statusReason: 'APPROVAL_MODE',
  preview: 'Yoga on the terrace',
  createdAt: '2026-12-13T07:00:00.000Z',
  actionPath: '/community/events/221/approve',
  ...over,
});

export const sanctionRaw = (over: Record<string, unknown> = {}) => ({
  id: 77,
  userId: 412,
  displayName: 'Priya S.',
  unitLabel: 'B-1204',
  sanctionType: 'POSTING_BAN',
  reasonCode: 'SPAM',
  note: 'Repeated ads',
  status: 'ACTIVE',
  endsAt: '2026-12-30T18:29:59.999Z',
  issuedBy: 'Rajesh K.',
  createdAt: '2026-12-14T08:30:00.000Z',
  liftedAt: null,
  ...over,
});

export const summaryRaw = (over: Record<string, unknown> = {}) => ({
  openReportTargets: 4,
  pendingPosts: 2,
  pendingComments: 0,
  pendingListings: 1,
  pendingGroups: 1,
  pendingEvents: 1,
  activeBans: 2,
  upcomingEvents: 5,
  activeListings: 38,
  openLostFound: 6,
  postsLast7Days: 41,
  ...over,
});

/** GroupMemberDto (members list item; approve / reject / remove / PATCH return it). */
export const memberRaw = (over: Record<string, unknown> = {}) => ({
  id: 90,
  userId: null,
  displayName: 'Tara N.',
  unitLabel: 'A-103',
  role: 'MEMBER',
  status: 'ACTIVE',
  requestMessage: null,
  joinedAt: '2026-12-01T05:00:00.000Z',
  notifyMuted: null,
  version: 2,
  ...over,
});

/** `data` of a spec 8.0 `Page<T>` (BE README D1). */
export const pageOf = (items: unknown[], over: Record<string, unknown> = {}) => ({
  items,
  page: 1,
  limit: 20,
  total: items.length,
  ...over,
});
/** `data` of a `CursorPage<T>`. */
export const cursorOf = (items: unknown[], nextCursor: string | null = null) => ({ items, nextCursor });
