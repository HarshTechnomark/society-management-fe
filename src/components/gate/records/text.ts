/**
 * Message keys of the 27.7 screens (`gate.records.*`): outbox types, logbook kinds, entry and sync states, codes.
 * Codes: the console's own `gate.code.*` sentence first, then the daily and visitor tables, then the generic text;
 * server text is never shown (BR-27-55, BR-27-62).
 */
import type { MessageKey } from '@/lib/i18n';
import type { LogKind } from '@/lib/gate/records/logbook';
import { failureCode, hasCodeText } from '@/lib/gate/records/failures';
import type { OutboxView } from '@/lib/gate/engine.types';
import type { OutboxItemType } from '@/types/gate';
import { dailyCodeKey } from '../daily/errorText';

export const typeKey = (type: OutboxItemType | 'ENTRY'): MessageKey =>
  `gate.records.type.${type}` as MessageKey;
export const kindKey = (kind: LogKind): MessageKey => `gate.records.kind.${kind}` as MessageKey;
/** Entry statuses (server rows) and outbox statuses (local rows) share one key space. */
export const statusKey = (status: string): MessageKey => `gate.records.status.${status}` as MessageKey;

/** The plain sentence of a code (null code: generic). */
export function codeText(code: string | null): MessageKey {
  if (hasCodeText(code)) return `gate.code.${code}` as MessageKey;
  return dailyCodeKey(code);
}

/** The sentence of a failure-queue item. */
export const failureText = (v: Pick<OutboxView, 'status' | 'resultCode'>): MessageKey =>
  codeText(failureCode(v));

export const KIND_ICON: Record<LogKind, string> = {
  VISITOR: '🙋',
  DELIVERY: '📦',
  STAFF: '🧹',
  KEY: '🔑',
  PATROL: '🛡',
  INCIDENT: '⚠',
  SOS: '🆘',
  SHIFT: '⇄',
  PARKING: '🅿',
  OTHER: '•',
};

/** Tone and icon of a row status (never colour alone: the word is always shown). */
export function statusLook(status: string): { tone: string; icon: string } {
  switch (status) {
    case 'INSIDE':
    case 'APPROVED':
    case 'APPLIED':
      return { tone: 'g-tone-ok', icon: '✓' };
    case 'WAITING':
    case 'PENDING':
    case 'SENDING':
    case 'HELD':
      return { tone: 'g-tone-amber', icon: '↻' };
    case 'DENIED':
    case 'REJECTED':
    case 'EXPIRED':
      return { tone: 'g-tone-red', icon: '!' };
    case 'CONFLICT':
    case 'SUPERSEDED':
      return { tone: 'g-tone-blue', icon: 'ⓘ' };
    default:
      return { tone: 'g-tone-muted', icon: '•' };
  }
}
