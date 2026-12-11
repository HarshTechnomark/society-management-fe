/** Module 25 Visitors tab over the module 17 resident routes (`/me/visitors*`, `/me/visitor-passes*`, `/me/deliveries*`). */
import type {
  Delivery,
  EntryStatus,
  PassType,
  VisitorEntry,
  VisitorPass,
  VisitorType,
  Weekday,
} from './visitors';

/** `EntryDto` as `/me/visitors` returns it (no `watchlist`, no `syncConflict`), with the approval window. */
export interface MyVisit extends Omit<VisitorEntry, 'watchlist' | 'syncConflict' | 'approvedVia'> {
  approvalExpiresAt: string | null;
  approverCount: number;
}

export interface MyVisitQuery {
  unitId?: number;
  status?: EntryStatus[];
  from?: string;
  to?: string;
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

/** A pass of my flat; `visitorMobile` only when I am the host or may see contacts. */
export interface MyPass extends VisitorPass {
  visitorMobile: string | null;
}

/** `GET /me/visitor-passes/:id`, `POST /me/visitor-passes` and `regenerate-code`: the pass with its secrets. */
export interface PassSecrets {
  id: number;
  passType: PassType;
  status: VisitorPass['status'];
  unitLabel: string | null;
  visitorName: string;
  code: string;
  qrToken: string;
  shareUrl: string;
  validFrom: string | null;
  validUntil: string | null;
  startDate: string | null;
  endDate: string | null;
  maxEntries: number | null;
  guestCount: number;
  version: number;
}

export type MyPassDetail = MyPass & Pick<PassSecrets, 'code' | 'qrToken' | 'shareUrl'>;

export interface MyPassQuery {
  unitId?: number;
  status?: VisitorPass['status'];
  passType?: PassType;
  page?: number;
  limit?: number;
}

/** Body of `POST /me/visitor-passes` (8.10.3; `hostType` is always UNIT on this route). */
export interface MyPassInput {
  passType: PassType;
  unitId: number;
  visitorType: VisitorType;
  visitorName: string;
  visitorMobile?: string;
  purpose?: string;
  guestCount?: number;
  validFrom?: string;
  validUntil?: string;
  maxEntries?: number;
  startDate?: string;
  endDate?: string;
  daysOfWeek?: Weekday[];
  windowStart?: string;
  windowEnd?: string;
  notifyOnEntry?: boolean;
  noteForGuard?: string;
  sendToVisitor?: boolean;
}

/** A parcel of my flat with its collection code and photo link (8.7.4). */
export interface MyDelivery extends Delivery {
  collectCode: string | null;
  photoUrl: string | null;
}

export interface MyDeliveryQuery {
  status?: Delivery['status'];
  unitId?: number;
  page?: number;
  limit?: number;
}
