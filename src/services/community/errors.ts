/**
 * Module 26 error codes (spec 12) → UI text. Known community codes use `community.err.<CODE>`; the rest fall back to
 * the resident app mapping (`errorText`: 402 "not in your plan", 423 suspended, 429, network, ...).
 * `COMMUNITY_POSTING_RESTRICTED` carries `errors[0].endsAt` (null = until lifted).
 */
import { errorText } from '@/components/resident/states/errorKey';
import { ApiError } from '@/lib/apiClient';
import { t, type MessageKey } from '@/lib/i18n';
import { formatDateTime } from '@/components/community/format';

export const COMMUNITY_ERROR_CODES = [
  'COMMUNITY_NO_UNIT',
  'COMMUNITY_ROLE_NOT_ALLOWED',
  'COMMUNITY_POSTING_RESTRICTED',
  'COMMUNITY_USER_BLOCKED',
  'COMMUNITY_SELF_MODERATION',
  'COMMUNITY_CANNOT_SANCTION_MODERATOR',
  'GROUP_NOT_MEMBER',
  'EVENT_RSVP_REQUIRED',
  'COMMUNITY_COMMENTS_LOCKED',
  'COMMUNITY_ALREADY_REPORTED',
  'COMMUNITY_SANCTION_ACTIVE',
  'EVENT_FULL',
  'EVENT_RSVP_DEADLINE_PASSED',
  'EVENT_FEE_LOCKED',
  'EVENT_GALLERY_CLOSED',
  'LISTING_RENEW_LIMIT',
  'LISTING_NOT_ACTIVE',
  'LISTING_INTEREST_SENT',
  'GROUP_NAME_TAKEN',
  'GROUP_LAST_ADMIN',
  'GROUP_ALREADY_MEMBER',
  'LOSTFOUND_CLAIM_PENDING',
  'COMMUNITY_CONTENT_BLOCKED',
  'COMMUNITY_REPLY_DEPTH',
  'COMMUNITY_SELF_ACTION',
  'COMMUNITY_BLOCK_LIMIT',
  'COMMUNITY_PIN_LIMIT',
  'EVENT_TIME_INVALID',
  'EVENT_VENUE_INVALID',
  'EVENT_CAPACITY_BELOW_CONFIRMED',
  'EVENT_COLLECTION_INVALID',
  'EVENT_CHARGE_HEAD_MISSING',
  'LISTING_PROHIBITED_ITEM',
  'GROUP_LIMIT_REACHED',
  'FILE_NOT_LINKABLE',
  'NO_BILL_TO',
  'DUPLICATE',
  'INVALID_STATE',
  'FEATURE_NOT_IN_PLAN',
] as const;
export type CommunityErrorCode = (typeof COMMUNITY_ERROR_CODES)[number];

const isCommunityCode = (c: string): c is CommunityErrorCode =>
  (COMMUNITY_ERROR_CODES as readonly string[]).includes(c);

/**
 * End of a posting ban: the BE sends `errors[0] = { field: 'endsAt', message, endsAt: ISO | null }` (null = until lifted;
 * the message is prose, never read as a date).
 */
export function banEndsAt(e: unknown): string | null {
  if (!(e instanceof ApiError) || e.code !== 'COMMUNITY_POSTING_RESTRICTED') return null;
  const v = (e.entry('endsAt') ?? e.errors?.[0])?.endsAt;
  return typeof v === 'string' && v && !Number.isNaN(Date.parse(v)) ? v : null;
}

/** True for the codes that mean "you cannot write here" (composer disabled, not a toast). */
export const isWriteBlocked = (e: unknown): boolean =>
  e instanceof ApiError &&
  ['COMMUNITY_NO_UNIT', 'COMMUNITY_ROLE_NOT_ALLOWED', 'COMMUNITY_POSTING_RESTRICTED'].includes(e.code);

/** Text for a community API error in the UI language. */
export function communityErrorText(e: unknown): string {
  if (e instanceof ApiError && isCommunityCode(e.code)) {
    if (e.code === 'COMMUNITY_POSTING_RESTRICTED') {
      const end = banEndsAt(e);
      return end
        ? t('community.err.COMMUNITY_POSTING_RESTRICTED', { date: formatDateTime(end) })
        : t('community.err.COMMUNITY_POSTING_RESTRICTED_OPEN');
    }
    return t(`community.err.${e.code}` as MessageKey);
  }
  return errorText(e);
}
