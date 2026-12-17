/**
 * Shapes of the 27.5 daily work routes as the backend answers them (BE gate-console README section 9). Only the
 * fields the console screens read are typed; unknown extra fields are ignored.
 */

/** `GET /gate/deliveries` item (9.3). */
export interface DeliveryRow {
  id: number;
  unitId: number;
  unitLabel: string;
  courierName: string;
  recipientName: string | null;
  packageCount: number;
  shelfLabel: string | null;
  isPerishable: boolean;
  status: 'AT_GATE' | 'COLLECTED' | 'RETURNED' | string;
  receivedAt: string;
  ageHours: number;
  codeLocked: boolean;
  handoverAllowed: boolean;
  hasPhoto: boolean;
  version: number;
}

/** `GET /gate/keys` item (9.10). */
export interface KeyEntry {
  id: number;
  keyLabel: string;
  keyTag: string;
  issuedToType: KeyToType;
  issuedToName: string;
  issuedToMobile: string | null;
  unitLabel: string | null;
  purpose: string;
  issuedAt: string;
  dueBackAt: string;
  status: 'OUT' | 'RETURNED' | 'LOST' | string;
  overdue: boolean;
  version: number;
}
export type KeyToType = 'RESIDENT' | 'STAFF' | 'VENDOR' | 'GUARD' | 'OTHER';

/** `GET /gate/access-cards/lookup` (9.10). */
export interface AccessCard {
  id: number;
  cardNumber: string;
  status: string;
  holderName: string | null;
  holderType: string | null;
  unitLabel: string | null;
  validUntil: string | null;
  zones: { id: number; name: string }[];
}

/** `GET /gate/move-requests` item (9.7). */
export interface MoveItem {
  id: number;
  unitLabel: string;
  type: 'MOVE_IN' | 'MOVE_OUT';
  slotStart: string;
  slotEnd: string;
  liftLabel: string | null;
  vehicleNumber: string | null;
  moverCompany: string | null;
  helperCount: number | null;
  itemsNote: string | null;
  status: 'APPROVED' | 'IN_PROGRESS' | string;
  version: number;
  startedAt?: string | null;
  completedAt?: string | null;
}

/** `GET /gate/renovation-permits` item (9.7). */
export interface RenovationItem {
  id: number;
  unitLabel: string;
  contractorName: string | null;
  contractorCompany: string | null;
  contractorMobile: string | null;
  workerCount: number | null;
  dailyStartTime: string | null;
  dailyEndTime: string | null;
  status: 'IN_PROGRESS' | 'SUSPENDED' | string;
  conditions: string | null;
}

/** `GET /gate/amenity-bookings/today` item (9.8). */
export interface AmenityBooking {
  id: number;
  bookingNo: string;
  amenityName: string;
  unitLabel: string;
  bookerFirstName: string | null;
  slotLabel: string | null;
  startAt: string;
  endAt: string;
  headcount: number | null;
  status: 'CONFIRMED' | 'CHECKED_IN' | 'COMPLETED' | 'NO_SHOW' | string;
}
export interface AmenityCheckInResult {
  id: number;
  bookingNo: string;
  amenityName: string;
  unitLabel: string;
  slotLabel: string | null;
  status: 'CHECKED_IN';
  checkedInAt: string;
  headcount: number | null;
}

/** `GET /gate/parking/guest-slots` (9.9). */
export interface GuestSlots {
  free: { id: number; slotCode: string; vehicleClass: string; location: string | null }[];
  active: {
    id: number;
    slotCode: string;
    guestName: string;
    guestRegNo: string;
    hostUnitLabel: string | null;
    guestEndsAt: string | null;
    overstay: boolean;
  }[];
  bookingsToday: {
    id: number;
    slotCode: string;
    guestName: string;
    guestRegNo: string;
    hostUnitLabel: string | null;
    guestStartsAt: string | null;
    guestEndsAt: string | null;
  }[];
}
export interface GuestSession {
  id: number;
  slotCode: string;
  guestName: string;
  guestRegNo: string;
  hostUnitLabel: string | null;
  status: string;
  guestEndsAt: string | null;
  version: number;
}

/** `GET /gate/notices` item (9.11). */
export interface GateNotice {
  id: number;
  title: string;
  bodyText: string;
  category: string | null;
  priority: string | null;
  isPinned: boolean;
  publishedAt: string;
  expiresAt: string | null;
}

/** Person card of `GET /gate/staff/search` / `POST /gate/staff/lookup` (9.4) as the console keeps it. */
export interface StaffPerson {
  personType: 'STAFF' | 'HELP';
  personId: number;
  name: string;
  label: string;
  mobile: string | null;
  units: string[];
  insideNow: boolean;
  canEnter: boolean;
  blockReason: string | null;
  verificationStatus: string;
  /** Last 4 digits the guard searched with online (offline search by digits, BR-27-17). */
  last4?: string | null;
  /** When the card came from the server (ms). */
  seenAt?: number;
  stale?: boolean;
}
