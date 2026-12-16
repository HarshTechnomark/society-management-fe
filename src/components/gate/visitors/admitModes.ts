/**
 * Admit-mode rules of the New Visitor form (BR-27-25, BR-27-49, module 17 BR-17-17 and BR-17-24):
 * - Send for Approval: online only, never for the society office, only when the plan has resident approval.
 *   Offline the form shows "No internet. Call the flat." instead.
 * - Phone Approved: always (asks for the resident's name).
 * - Guard Decision: only when the society's `approvalMode` is GUARD_DISCRETION or the visit is to the society office.
 */
import type { ApprovalMode, Destination, VisitorType } from '@/types/gate';
import { MOBILE_REQUIRED_TYPES, PHOTO_REQUIRED_TYPES } from '@/types/gate';

export type RequestOption = 'AVAILABLE' | 'OFFLINE' | 'HIDDEN';

export interface AdmitOptions {
  request: RequestOption;
  phone: boolean;
  guard: boolean;
}

export function admitOptions(input: {
  online: boolean;
  destination: Destination;
  approvalMode: ApprovalMode | null;
  /** `config.features.walkIn` (null when the config is not known yet: allowed, the server decides). */
  walkInFeature: boolean | null;
}): AdmitOptions {
  const office = input.destination === 'SOCIETY_OFFICE';
  const request: RequestOption =
    office || input.walkInFeature === false ? 'HIDDEN' : input.online ? 'AVAILABLE' : 'OFFLINE';
  return {
    request,
    phone: true,
    guard: input.approvalMode === 'GUARD_DISCRETION' || office,
  };
}

/** BR-17-24: an online walk-in of GUEST, SERVICE or OTHER needs a photo when `capturePhoto` is on (offline is exempt). */
export const photoRequired = (type: VisitorType, capturePhoto: boolean, online: boolean): boolean =>
  capturePhoto && online && PHOTO_REQUIRED_TYPES.includes(type);

/** BR-17-14. */
export const mobileRequired = (type: VisitorType): boolean => MOBILE_REQUIRED_TYPES.includes(type);
