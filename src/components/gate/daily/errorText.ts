/**
 * BR-27-62 for the daily work screens: every server or client code they can meet maps to one plain sentence in the
 * guard's language (`gate.daily.err.*`), the rest falls back to the visitor-screen table (`codeKey`) and then to
 * "Something went wrong. Try again." Server `message` text is never shown.
 */
import type { MessageKey } from '@/lib/i18n';
import { codeKey } from '../visitors/errorText';

const KEYS: Record<string, MessageKey> = {
  // deliveries (module 17)
  DELIVERY_NOT_FOUND: 'gate.daily.err.deliveryNotFound',
  DELIVERY_CODE_INVALID: 'gate.daily.err.codeInvalid',
  DELIVERY_CODE_LOCKED: 'gate.daily.err.codeLocked',
  HANDOVER_NOT_ALLOWED: 'gate.daily.err.handoverNotAllowed',
  INVALID_STATE: 'gate.daily.err.invalidState',
  // staff and help (module 20)
  STAFF_NOT_FOUND: 'gate.daily.err.personNotFound',
  HELP_NOT_FOUND: 'gate.daily.err.personNotFound',
  CREDENTIAL_NOT_RECOGNISED: 'gate.daily.err.credential',
  ALREADY_INSIDE: 'gate.daily.err.alreadyInside',
  STAFF_ALREADY_INSIDE: 'gate.daily.err.alreadyInside',
  NOT_INSIDE: 'gate.daily.err.notInside',
  PERSON_BLACKLISTED: 'gate.daily.err.blacklisted',
  PERSON_NOT_ALLOWED: 'gate.daily.err.notAllowed',
  HELP_NO_ACTIVE_UNITS: 'gate.daily.err.noFlats',
  VERIFICATION_REQUIRED: 'gate.daily.err.verification',
  EVENT_TIME_INVALID: 'gate.daily.err.eventTime',
  LOCATION_NOT_FOUND: 'gate.daily.err.locationNotFound',
  // keys and cards (module 17)
  KEY_ALREADY_OUT: 'gate.daily.err.keyOut',
  DUE_BACK_INVALID: 'gate.daily.err.dueBack',
  DEPOSIT_UNIT_REQUIRED: 'gate.daily.err.depositUnit',
  KEY_ENTRY_NOT_FOUND: 'gate.daily.err.keyNotFound',
  ACCESS_CARD_NOT_FOUND: 'gate.daily.err.cardNotFound',
  // moves (module 09)
  MOVE_REQUEST_NOT_FOUND: 'gate.daily.err.moveNotFound',
  GATE_PASS_INVALID: 'gate.daily.err.gatePass',
  STALE_VERSION: 'gate.daily.err.stale',
  SOCIETY_SUSPENDED: 'gate.daily.err.suspended',
  // amenity (module 18)
  CHECKIN_TOKEN_INVALID: 'gate.daily.err.bookingNotFound',
  CHECKIN_WINDOW_CLOSED: 'gate.daily.err.window',
  // guest parking (module 19)
  GUEST_SLOT_UNAVAILABLE: 'gate.daily.err.slotTaken',
  NO_FREE_GUEST_SLOT: 'gate.daily.err.noSlot',
  GUEST_ALREADY_PARKED: 'gate.daily.err.alreadyParked',
  SLOT_NOT_GUEST: 'gate.daily.err.slotTaken',
  SLOT_OUT_OF_SERVICE: 'gate.daily.err.slotTaken',
  SLOT_NOT_FOUND: 'gate.daily.err.slotTaken',
  GUEST_WINDOW_INVALID: 'gate.daily.err.hours',
  VEHICLE_NUMBER_INVALID: 'gate.visitor.err.vehicle',
  ALLOTMENT_NOT_FOUND: 'gate.daily.err.sessionNotFound',
  // building issue (module 15)
  QR_NOT_FOUND: 'gate.daily.err.locationNotFound',
  LOCATION_ARCHIVED: 'gate.daily.err.locationNotFound',
  AFFECTED_LEVEL_INVALID: 'gate.daily.err.locationNotFound',
  CATEGORY_NOT_FOUND: 'gate.daily.err.category',
  CATEGORY_ARCHIVED: 'gate.daily.err.category',
  CATEGORY_SCOPE_MISMATCH: 'gate.daily.err.category',
  SUBCATEGORY_PARENT_MISMATCH: 'gate.daily.err.category',
  SIMILAR_ISSUE_EXISTS: 'gate.daily.err.similar',
  // replays
  IDEMPOTENCY_KEY_REUSED: 'gate.daily.err.conflict',
  CLIENT_EVENT_CONFLICT: 'gate.daily.err.conflict',
  FILE_NOT_LINKABLE: 'gate.daily.err.photo',
};

/** The message key of a code on a daily screen. */
export const dailyCodeKey = (code: string | null | undefined): MessageKey =>
  (code && KEYS[code]) || codeKey(code);
