/**
 * Plain sentences for the safety screens (BR-27-62): every code a 27.6 call can return maps to `gate.safety.err.*`;
 * the visitor screens' map covers the shared ones (offline, validation, permission, plan); the rest says "Something
 * went wrong. Try again." Server text is never shown.
 */
import { codeKey } from '@/components/gate/visitors/errorText';
import type { MessageKey } from '@/lib/i18n';

const KEYS: Record<string, MessageKey> = {
  SOS_NOT_FOUND: 'gate.safety.err.sosNotFound',
  SOS_ALREADY_ACKNOWLEDGED: 'gate.safety.err.alreadyAcknowledged',
  INVALID_STATE: 'gate.safety.err.sosClosed',
  EMERGENCY_PROFILE_LOCKED: 'gate.safety.err.sosClosed',
  EMERGENCY_NOT_FOUND: 'gate.safety.err.emergencyEnded',
  EMERGENCY_NOT_ACTIVE: 'gate.safety.err.emergencyEnded',
  EMERGENCY_RESPONSES_DISABLED: 'gate.safety.err.responsesOff',
  EMERGENCY_UNIT_REQUIRED: 'gate.safety.err.flatNotInAlert',
  ROUND_NOT_FOUND: 'gate.safety.err.roundNotFound',
  ROUND_CLOSED: 'gate.safety.err.roundClosed',
  CHECKPOINT_TOKEN_INVALID: 'gate.safety.err.tokenInvalid',
  CHECKPOINT_NOT_IN_ROUND: 'gate.safety.err.notInRound',
  CHECKPOINT_NOT_ACTIVE: 'gate.safety.err.tokenInvalid',
  LOCATION_INVALID: 'gate.safety.err.location',
  FILE_NOT_LINKABLE: 'gate.safety.err.photo',
  CLIENT_EVENT_CONFLICT: 'gate.safety.err.appError',
  IDEMPOTENCY_KEY_REUSED: 'gate.safety.err.appError',
  REQUEST_IN_PROGRESS: 'gate.safety.err.busy',
  NEEDS_INTERNET: 'gate.safety.err.needsInternet',
};

export const safetyErrKey = (code: string | null | undefined): MessageKey =>
  (code && KEYS[code]) || codeKey(code);

/** 24-hour time in the society's timezone, Western digits. */
export function hhmm(iso: string | null | undefined, timeZone = 'Asia/Kolkata'): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    numberingSystem: 'latn',
    timeZone,
  }).format(d);
}

/** `datetime-local` value of an instant in the society's timezone (`YYYY-MM-DDTHH:mm`). */
export function localInputValue(ms: number, timeZone = 'Asia/Kolkata'): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    numberingSystem: 'latn',
    timeZone,
  }).formatToParts(new Date(ms));
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')}T${hour}:${get('minute')}`;
}

/** Offset of `timeZone` at `ms`, in minutes east of UTC. */
function offsetMinutes(ms: number, timeZone: string): number {
  const local = localInputValue(ms, timeZone);
  const asUtc = Date.parse(`${local}:00Z`);
  return Math.round((asUtc - Math.floor(ms / 60_000) * 60_000) / 60_000);
}

/** ISO instant of a `datetime-local` value read in the society's timezone; null when it is not a time. */
export function fromLocalInput(value: string, timeZone = 'Asia/Kolkata'): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const asUtc = Date.parse(`${value}:00Z`);
  if (Number.isNaN(asUtc)) return null;
  const off = offsetMinutes(asUtc, timeZone);
  return new Date(asUtc - off * 60_000).toISOString();
}
