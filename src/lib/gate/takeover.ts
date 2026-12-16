/**
 * Full-screen takeovers of spec 27 11.1 / BR-27-61: one at a time, the newest wins. A takeover either uses the
 * shell's standard card (`kind` + translated `titleKey` / `textKey`) or renders its own content (`render`).
 * Approved returns by itself after 3 seconds (`autoCloseMs`).
 */
import type { ReactNode } from 'react';
import type { MessageKey } from '@/lib/i18n';

export type TakeoverKind =
  | 'APPROVED'
  | 'DENIED'
  | 'TIMED_OUT'
  | 'BLACKLIST'
  | 'SOS'
  | 'SOS_OFFLINE'
  | 'KIOSK_HELP'
  | 'UPDATE_REQUIRED'
  | 'CUSTOM';

export interface Takeover {
  kind: TakeoverKind;
  titleKey?: MessageKey;
  textKey?: MessageKey;
  values?: Record<string, string | number>;
  /** Closes itself after this many ms (Approved: 3000). */
  autoCloseMs?: number;
  /** Own content instead of the standard card; gets `close`. */
  render?: (close: () => void) => ReactNode;
  /** SOS and blacklist are announced assertively (BR-27-63). */
  assertive?: boolean;
  onClose?: () => void;
}

/** Tone, icon and default texts of each kind (status is never colour only). */
export const TAKEOVER_LOOK: Record<
  TakeoverKind,
  { tone: 'ok' | 'bad' | 'muted' | 'info'; icon: string; titleKey: MessageKey; autoCloseMs?: number }
> = {
  APPROVED: { tone: 'ok', icon: '✓', titleKey: 'gate.takeover.approved', autoCloseMs: 3000 },
  DENIED: { tone: 'bad', icon: '✕', titleKey: 'gate.takeover.denied' },
  TIMED_OUT: { tone: 'muted', icon: '◷', titleKey: 'gate.takeover.timedOut' },
  BLACKLIST: { tone: 'bad', icon: '⊘', titleKey: 'gate.takeover.blacklist' },
  SOS: { tone: 'bad', icon: '!', titleKey: 'gate.takeover.sos' },
  SOS_OFFLINE: { tone: 'bad', icon: '!', titleKey: 'gate.takeover.sosOffline' },
  KIOSK_HELP: { tone: 'info', icon: 'i', titleKey: 'gate.takeover.kiosk' },
  UPDATE_REQUIRED: { tone: 'info', icon: '↻', titleKey: 'gate.takeover.update' },
  CUSTOM: { tone: 'info', icon: 'i', titleKey: 'gate.takeover.notice' },
};

export interface TakeoverStore {
  get(): Takeover | null;
  show(t: Takeover): void;
  clear(): void;
  subscribe(fn: () => void): () => void;
}

export function createTakeoverStore(): TakeoverStore {
  let current: Takeover | null = null;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach(l => l());
  return {
    get: () => current,
    show(t) {
      current = t;
      emit();
    },
    clear() {
      const was = current;
      current = null;
      was?.onClose?.();
      emit();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
