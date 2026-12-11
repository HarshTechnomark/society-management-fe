/**
 * Module 25 part b: resident answers of the module 12 and 17 `/me/*` routes the Pay hub and Visitors tab use, shaped like
 * the BE DTOs (`gate.dto.ts` resident view, `gate.passes.core.ts passSecrets`, `payments.admin.resident.ts myPayment`).
 */
import { sampleMe } from './helpers';
import { appConfigRaw, shellRoutes, unitsRaw } from './residentFixtures';
import { ok } from './helpers';
import { setMe } from '@/lib/auth';

export const RESIDENT_PERMS = [
  'resident.home.view',
  'resident.dues.view',
  'resident.payments.view',
  'resident.payments.create',
  'resident.visitors.view',
  'resident.visitors.create',
  'resident.visitors.approve',
  'resident.household.view',
  'resident.helpdesk.view',
];

/** Signs in a resident of society 1 (flats 51 and 77, 51 active). */
export function signInResident(permissions: string[] = RESIDENT_PERMS) {
  const me = sampleMe({ permissions });
  me.session.clientApp = 'RESIDENT';
  setMe(me);
  return me;
}

/** Shell routes with app-config features changed. */
export const routesWith = (features: Record<string, boolean> = {}, over: Record<string, unknown> = {}) => {
  const base = appConfigRaw();
  return shellRoutes(
    appConfigRaw({ features: { ...(base.features as object), ...features }, ...over }),
    unitsRaw(),
  );
};

export const visitRaw = (over: Record<string, unknown> = {}) => ({
  id: 9012,
  status: 'WAITING',
  visitorType: 'GUEST',
  destination: 'UNIT',
  unitId: 51,
  unitLabel: 'B-1204',
  visitor: { id: 3110, name: 'Ramesh Kumar', mobileMasked: '98XXXXX678', visitCount: 3, lastVisitAt: null },
  purpose: 'Family visit',
  guestCount: 1,
  vehicleNumber: null,
  source: 'WALK_IN',
  passId: null,
  decisionSource: null,
  decidedByName: null,
  decidedAt: null,
  decisionNote: null,
  approvalExpiresAt: new Date(Date.now() + 120_000).toISOString(),
  approvalRequestCount: 1,
  approverCount: 2,
  entryGate: { id: 501, name: 'Gate 1' },
  exitGate: null,
  checkedInAt: null,
  checkedOutAt: null,
  expectedMinutes: null,
  isOvernight: false,
  hasPhoto: false,
  version: 1,
  createdAt: new Date().toISOString(),
  ...over,
});

export const myPassRaw = (over: Record<string, unknown> = {}) => ({
  id: 77,
  passType: 'ONE_TIME',
  hostType: 'UNIT',
  status: 'ACTIVE',
  unitId: 51,
  unitLabel: 'B-1204',
  hostUserId: 101,
  hostName: 'Rajesh Kulkarni',
  visitorType: 'GUEST',
  visitorName: 'Anita Rao',
  visitorMobileMasked: '98XXXXX111',
  visitorMobile: '9876500111',
  purpose: null,
  guestCount: 2,
  validFrom: '2026-12-11T12:30:00.000Z',
  validUntil: '2026-12-11T14:30:00.000Z',
  maxEntries: 1,
  startDate: null,
  endDate: null,
  daysOfWeek: null,
  windowStart: null,
  windowEnd: null,
  entriesUsed: 0,
  version: 1,
  createdAt: '2026-12-10T10:00:00.000Z',
  ...over,
});

export const secretsRaw = (over: Record<string, unknown> = {}) => ({
  id: 77,
  passType: 'ONE_TIME',
  status: 'ACTIVE',
  unitLabel: 'B-1204',
  visitorName: 'Anita Rao',
  code: '482913',
  qrToken: 'qr.token.value',
  shareUrl: 'https://my.societyapp.in/p/abc',
  validFrom: '2026-12-11T12:30:00.000Z',
  validUntil: '2026-12-11T14:30:00.000Z',
  startDate: null,
  endDate: null,
  maxEntries: 1,
  guestCount: 2,
  version: 1,
  ...over,
});

export const myDeliveryRaw = (over: Record<string, unknown> = {}) => ({
  id: 41,
  unitId: 51,
  unitLabel: 'B-1204',
  courierName: 'Amazon',
  recipientName: null,
  packageCount: 2,
  shelfLabel: 'A-3',
  isPerishable: false,
  status: 'AT_GATE',
  receivedAt: '2026-12-11T05:00:00.000Z',
  ageHours: 2,
  collectedAt: null,
  collectMethod: null,
  collectedByName: null,
  returnedAt: null,
  returnReason: null,
  version: 1,
  collectCode: '7731',
  photoUrl: null,
  ...over,
});

export const paymentDetailRaw = (over: Record<string, unknown> = {}) => ({
  id: 7781,
  unitId: 51,
  unitLabel: 'B-1204',
  payerName: 'Rajesh Kulkarni',
  source: 'ONLINE',
  method: 'UPI',
  status: 'CAPTURED',
  amountPaise: 800900,
  convenienceFeePaise: 0,
  convenienceFeeGstPaise: 0,
  grossAmountPaise: 800900,
  toInvoicesPaise: 800900,
  toCollectionsPaise: 0,
  toAdvancePaise: 0,
  refundedPaise: 0,
  refundStatus: 'NONE',
  displayStatus: 'PAID',
  paymentDate: '2026-11-20',
  capturedAt: '2026-11-20T06:00:00.000Z',
  receiptNo: 'RCT/2026-27/000046',
  receiptStatus: 'ISSUED',
  referenceNo: 'pay_123',
  version: 1,
  receiptRevision: 1,
  allocations: [
    {
      id: 1,
      source: 'PAYMENT',
      targetType: 'INVOICE',
      invoiceId: 123,
      invoiceNo: 'INV/2026-27/000123',
      collectionRequestId: null,
      collectionTitle: null,
      amountPaise: 680900,
      reasonCode: null,
      reversalOfId: null,
      allocatedOn: '2026-11-20',
    },
    {
      id: 2,
      source: 'PAYMENT',
      targetType: 'INVOICE',
      invoiceId: 87,
      invoiceNo: 'INV/2026-27/000087',
      collectionRequestId: null,
      collectionTitle: null,
      amountPaise: 120000,
      reasonCode: null,
      reversalOfId: null,
      allocatedOn: '2026-11-20',
    },
  ],
  cheque: null,
  refunds: [],
  ...over,
});

/** `GET /me/dues` with the flats of `unitsRaw()` (51 and 77). */
export const residentDuesRaw = () => ({
  units: [
    {
      unitId: 51,
      unitLabel: 'B-1204',
      relation: 'OWNER',
      outstandingPaise: 800900,
      overduePaise: 800900,
      nextDueDate: '2026-10-10',
      openInvoiceCount: 2,
    },
    {
      unitId: 77,
      unitLabel: 'A-0301',
      relation: 'TENANT',
      outstandingPaise: 0,
      overduePaise: 0,
      nextDueDate: null,
      openInvoiceCount: 0,
    },
  ],
});

export const listOf = (items: unknown[]) =>
  ok(items, 'OK', { pagination: { page: 1, limit: 20, total: items.length, totalPages: 1 } });
