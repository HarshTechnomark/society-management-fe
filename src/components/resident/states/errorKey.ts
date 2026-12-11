/** The message of an API error in the UI language (spec 25 sections 11.13 and 12: known codes use `errors.<CODE>`). */
import { ApiError } from '@/lib/apiClient';
import { t, type MessageKey } from '@/lib/i18n';

const BY_CODE: Partial<Record<string, MessageKey>> = {
  NETWORK_ERROR: 'errors.NETWORK',
  OFFLINE_ACTION: 'errors.OFFLINE_ACTION',
  SW_UPDATE_REQUIRED: 'errors.SW_UPDATE_REQUIRED',
  PERMISSION_DENIED: 'errors.PERMISSION_DENIED',
  STALE_VERSION: 'errors.STALE_VERSION',
  SOCIETY_SUSPENDED: 'errors.SOCIETY_SUSPENDED',
  SOCIETY_CLOSED: 'errors.SOCIETY_CLOSED',
  RATE_LIMITED: 'errors.RATE_LIMITED',
  UNIT_NOT_FOUND: 'errors.UNIT_NOT_FOUND',
  LOCALE_NOT_AVAILABLE: 'errors.LOCALE_NOT_AVAILABLE',
  HOME_LAYOUT_INVALID: 'errors.HOME_LAYOUT_INVALID',
  EXPORT_IN_PROGRESS: 'errors.EXPORT_IN_PROGRESS',
  EXPORT_NOT_READY: 'errors.EXPORT_NOT_READY',
  EXPORT_NOT_FOUND: 'errors.EXPORT_NOT_FOUND',
  REAUTH_REQUIRED: 'errors.REAUTH_REQUIRED',
  INTERNAL_ERROR: 'errors.INTERNAL',
};

/** The key for an error, by code first and then by HTTP status (402, 403, 404, 429, 5xx); null when unknown. */
export function errorKey(e: unknown): MessageKey | null {
  if (!(e instanceof ApiError)) return e === undefined || e === null ? null : 'errors.INTERNAL';
  const byCode = BY_CODE[e.code];
  if (byCode) return byCode;
  if (e.status === 0) return 'errors.NETWORK';
  if (e.status === 402) return 'errors.NOT_IN_PLAN';
  if (e.status === 403) return 'errors.PERMISSION_DENIED';
  if (e.status === 404) return 'errors.NOT_FOUND';
  if (e.status === 429) return 'errors.RATE_LIMITED';
  if (e.status >= 500) return 'errors.INTERNAL';
  return null;
}

/**
 * Text for an error: the translated key for a known code or status; for other 4xx codes the server's message (it comes
 * in the UI language, `Accept-Language`); else the generic line.
 */
export function errorText(e: unknown): string {
  if (e instanceof ApiError && !BY_CODE[e.code] && e.status >= 400 && e.status < 500) {
    if (![402, 403, 404, 429].includes(e.status) && e.message) return e.message;
  }
  return t(errorKey(e) ?? 'errors.INTERNAL');
}
