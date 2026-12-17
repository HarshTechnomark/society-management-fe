/**
 * Failure Queue rules (spec 27 BR-27-30, BR-27-31, 5.9, 6.1): pure, no I/O.
 *
 * Items: REJECTED (incl. `TARGET_REJECTED`), EXPIRED, and CONFLICT ("already done" results, shown for information).
 * The actions matrix:
 *
 * | Status    | View | Retry                                    | Edit and resend                          | Discard | Report incident      | Paper register |
 * | --------- | ---- | ---------------------------------------- | ---------------------------------------- | ------- | -------------------- | -------------- |
 * | REJECTED  | yes  | only `PERMISSION_DENIED`, `FEATURE_NOT_IN_PLAN` (after "ask your supervisor") | create types with a fixable code (`EDIT_CODES`): the original screen prefilled (`RESEND_SCREENS`), else an inline form with fields to fix | yes | when `incidentOffer` gives a body | no |
 * | EXPIRED   | yes  | no                                       | no (the time would be wrong)             | yes     | no                   | yes            |
 * | CONFLICT  | yes  | no                                       | no                                       | yes     | no                   | no             |
 *
 * Texts: the item's code in the guard's language (`gate.code.*`, then the daily and visitor tables), never server text.
 */
import { CODE_KEYS, incidentOffer, maskMobile, RETRYABLE_BY_GUARD } from '@/lib/gate/engine/pure';
import type { OutboxView } from '@/lib/gate/engine.types';
import type { DiscardReason } from '@/lib/gate/engine.types';
import type { OutboxItemType } from '@/types/gate';

export const FAILURE_STATUSES = ['REJECTED', 'EXPIRED', 'CONFLICT'] as const;
export const DISCARD_REASONS: DiscardReason[] = ['DUPLICATE', 'MISTAKE', 'VISITOR_LEFT', 'OTHER'];

/** Codes where changing the data can make the server accept the event. */
export const EDIT_CODES = [
  'UNIT_NOT_FOUND',
  'VALIDATION_FAILED',
  'BUSINESS_RULE_FAILED',
  'VEHICLE_NUMBER_INVALID',
  'LOCATION_NOT_FOUND',
  'CATEGORY_NOT_FOUND',
  'CATEGORY_ARCHIVED',
];

/** Types that create a record (a new event with new ids is a fair copy of the old one). */
export const EDIT_TYPES: OutboxItemType[] = [
  'VISITOR_ENTRY_CREATE',
  'PASS_ADMIT',
  'DELIVERY_RECEIVE',
  'INCIDENT_CREATE',
  'KEY_ISSUE',
  'BUILDING_ISSUE',
  'PARKING_VIOLATION',
];

/**
 * Screens that open prefilled for "Edit and resubmit" (BR-27-31, `?resend=<clientEventId>`). Other types keep the
 * inline form of the Failure Queue (flat and text fields).
 */
export const RESEND_SCREENS: Partial<Record<OutboxItemType, string>> = {
  VISITOR_ENTRY_CREATE: '/gate/visitors/new',
  DELIVERY_RECEIVE: '/gate/deliveries',
  BUILDING_ISSUE: '/gate/issues',
};

/** The original screen, prefilled with the refused item, or null when the type has no such screen. */
export function resendHref(view: Pick<OutboxView, 'type' | 'clientEventId'>): string | null {
  const path = RESEND_SCREENS[view.type];
  return path ? `${path}?resend=${encodeURIComponent(view.clientEventId)}` : null;
}

/** Text fields the guard may correct, in display order. */
export const EDIT_TEXT_FIELDS = [
  'name',
  'company',
  'purpose',
  'vehicleNumber',
  'courierName',
  'recipientName',
  'title',
  'description',
  'keyLabel',
  'issuedToName',
  'note',
] as const;
export type EditTextField = (typeof EDIT_TEXT_FIELDS)[number];

export interface EditPlan {
  /** The payload has a flat (`unitId` or `unitIds`) the guard can change. */
  flat: boolean;
  texts: EditTextField[];
}

export function editPlanOf(view: Pick<OutboxView, 'payload'>): EditPlan {
  const p = view.payload ?? {};
  return {
    flat: typeof p.unitId === 'number' || (Array.isArray(p.unitIds) && p.unitIds.length > 0),
    texts: EDIT_TEXT_FIELDS.filter(k => typeof p[k] === 'string'),
  };
}

export interface FailureActions {
  view: true;
  retry: boolean;
  edit: boolean;
  discard: boolean;
  incident: boolean;
  paper: boolean;
}

type FailureView = Pick<OutboxView, 'type' | 'status' | 'resultCode' | 'payload' | 'deviceRecordedAt'>;

export function failureActions(view: FailureView): FailureActions {
  const code = view.resultCode ?? '';
  const rejected = view.status === 'REJECTED';
  const plan = editPlanOf(view);
  return {
    view: true,
    retry: rejected && RETRYABLE_BY_GUARD.includes(code),
    edit:
      rejected &&
      EDIT_TYPES.includes(view.type) &&
      EDIT_CODES.includes(code) &&
      (plan.flat || plan.texts.length > 0 || !!RESEND_SCREENS[view.type]),
    discard: (FAILURE_STATUSES as readonly string[]).includes(view.status),
    incident: incidentOffer(view) !== null,
    paper: view.status === 'EXPIRED',
  };
}

/** The code of an item for its text: an EXPIRED item without a code is "too old". */
export function failureCode(view: Pick<OutboxView, 'status' | 'resultCode'>): string | null {
  if (view.resultCode) return view.resultCode;
  if (view.status === 'EXPIRED') return 'OFFLINE_EVENT_TOO_OLD';
  return null;
}

/** True when the console has its own `gate.code.*` sentence for the code. */
export const hasCodeText = (code: string | null) => !!code && CODE_KEYS.includes(code);

/** Tone of an item: red for blocked visitors and denied entries, amber for the rest, blue for conflicts. */
export function failureTone(view: Pick<OutboxView, 'status' | 'resultCode'>): 'red' | 'amber' | 'blue' {
  if (view.status === 'CONFLICT') return 'blue';
  if (
    ['VISITOR_BLACKLISTED', 'ENTERED_AFTER_DENIED', 'CLIENT_EVENT_CONFLICT'].includes(view.resultCode ?? '')
  )
    return 'red';
  return 'amber';
}

/** Applies the guard's corrections to a copy of the payload (the engine writes the new id and the time). */
export function editedPayload(
  view: Pick<OutboxView, 'payload'>,
  change: { unitId?: number | null; texts?: Partial<Record<EditTextField, string>> },
): Record<string, unknown> {
  const p: Record<string, unknown> = { ...view.payload };
  // the engine fills both again (BR-27-22); the keys stay where the route body has them (lane B routes are strict)
  if ('clientEventId' in p) p.clientEventId = '';
  if ('deviceRecordedAt' in p) p.deviceRecordedAt = '';
  if (change.unitId) {
    if (Array.isArray(p.unitIds)) p.unitIds = [change.unitId];
    else p.unitId = change.unitId;
  }
  for (const [k, v] of Object.entries(change.texts ?? {})) {
    if (typeof v !== 'string') continue;
    const t = v.trim();
    if (t) p[k] = t;
    else delete p[k];
  }
  return p;
}

// ------------------------------------------------------------------ View: data safe to show

const HIDDEN_KEYS = new Set([
  'clientEventId',
  'deviceRecordedAt',
  'code',
  'qrToken',
  'token',
  'pin',
  'photoFileId',
  'fileIds',
  'latitude',
  'longitude',
  'accuracyMeters',
  'checklist',
]);
const MOBILE_KEYS = new Set(['mobile', 'issuedToMobile']);

/** Key and value pairs of the original data for the View sheet: no codes, tokens or full mobile numbers. */
export function viewFields(payload: Record<string, unknown>): [string, string][] {
  const out: [string, string][] = [];
  for (const [k, v] of Object.entries(payload ?? {})) {
    if (HIDDEN_KEYS.has(k) || v === null || v === undefined || v === '') continue;
    if (typeof v === 'object') continue;
    const text = MOBILE_KEYS.has(k) && typeof v === 'string' && !v.includes('X') ? maskMobile(v) : String(v);
    out.push([k, text]);
  }
  return out;
}

/** One line per expired item for the paper register (BR-27-30): time, what, who, flat. Masked mobiles only. */
export function paperLine(
  view: Pick<OutboxView, 'type' | 'deviceRecordedAt' | 'payload'>,
  opts: { time: (iso: string) => string; typeLabel: string; flat?: string | null },
): string {
  const fields = Object.fromEntries(viewFields(view.payload));
  const who =
    fields.name ??
    fields.collectedByName ??
    fields.issuedToName ??
    fields.recipientName ??
    fields.title ??
    '';
  const mobile = fields.mobile ?? fields.issuedToMobile ?? '';
  return [opts.time(view.deviceRecordedAt), opts.typeLabel, who, mobile, opts.flat ?? '']
    .filter(Boolean)
    .join(' · ');
}
