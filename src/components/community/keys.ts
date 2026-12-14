/**
 * Module 26 plan keys (spec 2.2) and permission keys (2.1), free of client code so server route pages can import them.
 */
import { PERMISSIONS } from '@/constants/permissions';

export const COMMUNITY_FEATURE = {
  feed: 'community.community_feed',
  moderation: 'community.moderation_and_safety_layer',
  events: 'community.events_with_rsvp',
  perHeadFee: 'community.event_ticketing_and_contributions',
  collectionFee: 'community.festival_event_with_contributions',
  gallery: 'community.photo_gallery',
  marketplace: 'community.marketplace_and_classifieds',
  lostFound: 'community.lost_and_found',
  groups: 'community.interest_groups_and_clubs',
  /** Premium: listing `contactMode CONTACT_REQUEST` and `POST /listings/:id/interest`. */
  contactRelay: 'community.contact_privacy_relay',
} as const;

const CP = PERMISSIONS.community.posts;
const CE = PERMISSIONS.community.events;
const RC = PERMISSIONS.resident.community;
export const COMMUNITY_PERMS = {
  residentView: RC.view,
  residentCreate: RC.create,
  postsView: CP.view,
  postsEdit: CP.edit,
  postsDelete: CP.delete,
  postsApprove: CP.approve,
  eventsView: CE.view,
  eventsCreate: CE.create,
  eventsEdit: CE.edit,
  eventsDelete: CE.delete,
} as const;

/** Resident Community areas (spec 11.1-11.6): segment key, path inside the resident app, plan key. */
export const RESIDENT_AREAS = [
  { key: 'feed', path: '/community/feed', feature: COMMUNITY_FEATURE.feed },
  { key: 'events', path: '/community/events', feature: COMMUNITY_FEATURE.events },
  { key: 'marketplace', path: '/community/marketplace', feature: COMMUNITY_FEATURE.marketplace },
  { key: 'groups', path: '/community/groups', feature: COMMUNITY_FEATURE.groups },
  { key: 'lostFound', path: '/community/lost-found', feature: COMMUNITY_FEATURE.lostFound },
] as const;
export type ResidentArea = (typeof RESIDENT_AREAS)[number]['key'];

/** Admin Community sections (spec 11.8-11.13): path, view keys (any one), plan key. */
export const ADMIN_SECTIONS = [
  {
    key: 'moderation',
    href: '/admin/community/moderation',
    keys: [CP.view],
    feature: COMMUNITY_FEATURE.moderation,
  },
  { key: 'posts', href: '/admin/community/posts', keys: [CP.view], feature: COMMUNITY_FEATURE.feed },
  { key: 'events', href: '/admin/community/events', keys: [CE.view], feature: COMMUNITY_FEATURE.events },
  {
    key: 'marketplace',
    href: '/admin/community/marketplace',
    keys: [CP.view],
    feature: COMMUNITY_FEATURE.marketplace,
  },
  { key: 'groups', href: '/admin/community/groups', keys: [CP.view], feature: COMMUNITY_FEATURE.groups },
  {
    key: 'lostFound',
    href: '/admin/community/lost-found',
    keys: [CP.view],
    feature: COMMUNITY_FEATURE.lostFound,
  },
  {
    key: 'restrictions',
    href: '/admin/community/restrictions',
    keys: [CP.view],
    feature: COMMUNITY_FEATURE.moderation,
  },
  {
    key: 'settings',
    href: '/admin/community/settings',
    keys: [CP.view],
    feature: COMMUNITY_FEATURE.moderation,
  },
] as const;
export type AdminSection = (typeof ADMIN_SECTIONS)[number]['key'];

/** Route ids are positive integers; anything else is a 404 without a call. */
export const ROUTE_ID = /^[1-9]\d{0,19}$/;
export const routeId = (raw: string): number | null => {
  const id = Number(raw);
  return ROUTE_ID.test(raw) && Number.isSafeInteger(id) ? id : null;
};
