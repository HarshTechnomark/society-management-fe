/**
 * BR-27-62: every code the visitor and pass screens can meet maps to a plain sentence in the guard's language; the
 * server `message` is never shown. Unknown codes fall back to "Something went wrong. Try again."
 */
import { ApiError } from '@/lib/apiClient';
import type { EngineError } from '@/lib/gate/engine.types';
import { GateOfflineError, GatePhotoUploadError, LocalStorageFullError } from '@/lib/gate/errors';
import type { MessageKey } from '@/lib/i18n';

const KEYS: Record<string, MessageKey> = {
  OFFLINE: 'gate.visitor.err.offline',
  LOCAL_STORAGE_FULL: 'gate.error.storageFull',
  VALIDATION_FAILED: 'gate.visitor.err.validation',
  PERMISSION_DENIED: 'gate.visitor.err.permission',
  FEATURE_NOT_IN_PLAN: 'gate.visitor.err.plan',
  VISITOR_BLACKLISTED: 'gate.visitor.err.blacklisted',
  OFFLINE_APPROVAL_NOT_POSSIBLE: 'gate.visitor.err.offline',
  GUARD_DISCRETION_NOT_ALLOWED: 'gate.visitor.err.guardNotAllowed',
  MOBILE_REQUIRED: 'gate.visitor.err.mobileRequired',
  PHOTO_REQUIRED: 'gate.visitor.err.photoRequired',
  PHOTO_UPLOAD_FAILED: 'gate.visitor.err.photoUpload',
  UNIT_NOT_FOUND: 'gate.visitor.err.unitNotFound',
  INVALID_STATE: 'gate.visitor.err.alreadyDecided',
  VISITOR_ALREADY_DECIDED: 'gate.visitor.err.alreadyDecided',
  APPROVAL_TIMED_OUT: 'gate.visitor.err.timedOut',
  APPROVAL_RESEND_LIMIT: 'gate.visitor.err.resendLimit',
  APPROVAL_WINDOW_PASSED: 'gate.visitor.err.windowPassed',
  EXIT_DUPLICATE: 'gate.inside.err.alreadyOut',
  VISITOR_ENTRY_NOT_FOUND: 'gate.visitor.err.notFound',
  NOT_FOUND: 'gate.visitor.err.notFound',
  BUSINESS_RULE_FAILED: 'gate.visitor.err.validation',
  RATE_LIMITED: 'gate.visitor.err.rateLimited',
  CACHE_EXPIRED: 'gate.visitor.err.cacheExpired',
  CAMERA_DENIED: 'gate.pass.err.camera',
  SCAN_UNREADABLE: 'gate.pass.err.unreadable',
  PASS_INVALID: 'gate.pass.err.invalid',
  PASS_NOT_VALID_NOW: 'gate.pass.err.notValidNow',
  PASS_USED: 'gate.pass.err.used',
  PASS_EXPIRED: 'gate.pass.err.expired',
  PASS_CANCELLED: 'gate.pass.err.cancelled',
  PASS_NOT_FOUND: 'gate.pass.err.invalid',
  ONLINE_ONLY: 'gate.pass.err.onlineOnly',
  CODE_LOCKED: 'gate.pass.err.codeLocked',
};

/** The message key of a code. */
export const codeKey = (code: string | null | undefined): MessageKey =>
  (code && KEYS[code]) || 'gate.error.generic';

/** Code, field names and request id of anything a write can throw or return. */
export function failureOf(e: unknown): EngineError {
  if (e instanceof GateOfflineError) return { code: 'OFFLINE', status: 0 };
  if (e instanceof LocalStorageFullError) return { code: 'LOCAL_STORAGE_FULL', status: 0 };
  if (e instanceof GatePhotoUploadError) return { code: 'PHOTO_UPLOAD_FAILED', status: e.status };
  if (e instanceof ApiError)
    return {
      code: e.status === 0 ? 'OFFLINE' : e.code,
      status: e.status,
      fields: e.errors?.map(x => x.field),
      requestId: e.requestId,
    };
  if (e && typeof e === 'object' && 'code' in e && typeof (e as EngineError).code === 'string')
    return e as EngineError;
  return { code: 'UNKNOWN_ERROR', status: 0 };
}
