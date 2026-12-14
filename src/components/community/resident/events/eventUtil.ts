/**
 * Part b (events, spec 26 section 11.3) display and form helpers: society-time inputs (IST), the RSVP window
 * (BR-26-33), venue / audience / capacity / fee text and the category colours of the cards.
 */
import type { Tone } from '@/components/ui/Chip';
import type { MessageKey, MessageValues } from '@/lib/i18n';
import type { CommunityEvent, EventCategory, EventVenue, RsvpStatus } from '@/types/community';
import { fromLocalInput, rupees, societyToday, toLocalInput } from '../../format';

type T = (k: MessageKey, v?: MessageValues) => string;

/** Society-time `datetime-local` helpers live in `../../format` (shared with the admin form and part c). */
export { fromLocalInput, toLocalInput };
export const todayInSociety = societyToday;

/** RSVP closes at the deadline, else at the start (BR-26-29, 33). */
export const rsvpClosesAt = (e: Pick<CommunityEvent, 'rsvpDeadlineAt' | 'startAt'>) =>
  e.rsvpDeadlineAt ?? e.startAt;

/** A resident may change their RSVP while the event is PUBLISHED and before the deadline (BR-26-33). */
export function rsvpOpen(e: CommunityEvent, now = Date.now()): boolean {
  const at = Date.parse(rsvpClosesAt(e));
  return e.status === 'PUBLISHED' && (Number.isNaN(at) || at > now);
}

/** RSVPs that take part (used for "Cancel RSVP" and fee reversal notes). */
export const ACTIVE_RSVP: RsvpStatus[] = ['GOING', 'WAITLISTED', 'MAYBE'];

/** Cover colour of an event without a photo (spec 11.3 "cover photo or category colour"). */
export const CATEGORY_COVER: Record<EventCategory, string> = {
  FESTIVAL: 'bg-[#f3d9a4]',
  CULTURAL: 'bg-[#e7d1ef]',
  SPORTS: 'bg-[#cfe8d9]',
  KIDS: 'bg-[#fbd9c9]',
  WELLNESS: 'bg-[#d4ecea]',
  MEETUP: 'bg-[#d8e4f3]',
  WORKSHOP: 'bg-[#ece3cf]',
  OTHER: 'bg-[rgba(20,35,44,0.1)]',
};
export const CATEGORY_CHIP: Record<EventCategory, Tone> = {
  FESTIVAL: 'gold',
  CULTURAL: 'info',
  SPORTS: 'ok',
  KIDS: 'warn',
  WELLNESS: 'ok',
  MEETUP: 'info',
  WORKSHOP: 'neutral',
  OTHER: 'neutral',
};

/** Venue line: the location name, the amenity of the linked booking, or the free text (+ its note). */
export function venueLabel(v: EventVenue, t: T): string {
  const main =
    v.type === 'LOCATION'
      ? v.locationName
      : v.type === 'BOOKING'
        ? v.amenityName
          ? t('community.events.venue.booking', { amenity: v.amenityName })
          : null
        : v.venueText;
  const note = v.type !== 'CUSTOM' && v.venueText ? v.venueText : null;
  return [main ?? t('community.events.venue.unknown'), note].filter(Boolean).join(' · ');
}

/** "62 of 100 going" or "62 going" (unlimited). */
export const goingText = (e: CommunityEvent, t: T) =>
  e.capacity == null
    ? t('community.events.going', { n: e.confirmedHeadCount })
    : t('community.events.goingOf', { n: e.confirmedHeadCount, max: e.capacity });

/** "38 spots left", "Full" or "No limit". */
export function spotsText(e: CommunityEvent, t: T): string {
  if (e.capacity == null || e.seatsLeft == null) return t('community.events.spots.unlimited');
  if (e.seatsLeft <= 0)
    return e.allowWaitlist ? t('community.events.spots.fullWaitlist') : t('community.events.spots.full');
  return t('community.events.spots.left', { n: e.seatsLeft });
}

/** Fee chip: "₹250 per head" or "Collection"; null when free. */
export function feeChip(e: CommunityEvent, t: T): string | null {
  if (e.fee.mode === 'PER_HEAD' && e.fee.perHeadPaise != null)
    return t('community.events.fee.perHead', { amount: rupees(e.fee.perHeadPaise) });
  if (e.fee.mode === 'COLLECTION') return t('community.events.fee.collection');
  return null;
}

/** Status line of an RSVP: "Going (2 people)", "Waitlist, position 3", ... */
export function rsvpLine(status: RsvpStatus, heads: number, position: number | null, t: T): string {
  if (status === 'GOING') return t('community.rsvp.line.going', { n: heads });
  if (status === 'WAITLISTED')
    return position != null
      ? t('community.rsvp.line.waitlisted', { n: position })
      : t('community.rsvp.line.waitlistedNoPos');
  return t(`community.status.${status}` as MessageKey);
}
