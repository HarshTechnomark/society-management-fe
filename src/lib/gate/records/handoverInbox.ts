/**
 * The incoming guard's handover summary (spec 27 F22, US-27-13; gate-console README 11.3, D26).
 *
 * `POST /gate/shift/login` answers `pendingHandover` once: the newest shift of another guard at this gate, ended in
 * the last 12 hours and not acknowledged. No route can read it again, so the console keeps it in memory and sealed
 * in `drafts` (`__records:handover`, wiped with the reference data) until the guard acknowledges it
 * (`POST /gate/shift/handovers/:shiftId/acknowledge`), the server says it is gone, or 12 hours pass.
 */
import { ApiError } from '@/lib/apiClient';
import { isNetworkError } from '@/lib/gate/api';
import type { GateEngine } from '@/lib/gate/engine.types';
import { gateShiftService } from '@/services/gate/shift.service';
import type { PendingHandoverInfo, ShiftLoginResult } from '@/types/gate';
import { deleteDraft, loadDraft, saveDraft } from './drafts';

/** The server shows a handover for 12 hours after the shift ended. */
export const HANDOVER_SHOW_MS = 12 * 60 * 60 * 1000;

export interface IncomingHandover extends PendingHandoverInfo {
  /** The guard who signed in and received it. */
  forUserId: number;
  receivedAt: number;
}

let current: IncomingHandover | null = null;
let restored = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());

function setCurrent(v: IncomingHandover | null) {
  current = v;
  emit();
}

/** Still worth showing at `now`. */
export function isShowable(h: IncomingHandover | null, now = Date.now()): h is IncomingHandover {
  if (!h) return false;
  const ended = h.endedAt ? Date.parse(h.endedAt) : h.receivedAt;
  return Number.isFinite(ended) ? now - ended < HANDOVER_SHOW_MS : true;
}

export const handoverInbox = {
  get: (): IncomingHandover | null => current,
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },

  /** After every successful shift login: keep the summary, or forget an old one of this guard. */
  async capture(engine: GateEngine, result: Pick<ShiftLoginResult, 'me' | 'pendingHandover'>): Promise<void> {
    restored = true;
    if (result.pendingHandover) {
      const v: IncomingHandover = {
        ...result.pendingHandover,
        forUserId: result.me.id,
        receivedAt: Date.now(),
      };
      setCurrent(v);
      await saveDraft(engine, 'handover', v).catch(() => undefined);
    } else if (!current || current.forUserId === result.me.id) {
      if (current) setCurrent(null);
      await deleteDraft(engine, 'handover');
    }
  },

  /** After a reload: bring the stored summary back (once). */
  async restore(engine: GateEngine): Promise<IncomingHandover | null> {
    if (restored) return current;
    restored = true;
    const s = await loadDraft<IncomingHandover>(engine, 'handover').catch(() => null);
    if (s && !current) {
      if (isShowable(s.value)) setCurrent(s.value);
      else await deleteDraft(engine, 'handover');
    }
    return current;
  },

  async clear(engine: GateEngine): Promise<void> {
    setCurrent(null);
    await deleteDraft(engine, 'handover');
  },

  /** Tests only. */
  reset() {
    current = null;
    restored = false;
    emit();
  },
};

export type AcknowledgeOutcome =
  | { kind: 'DONE' }
  /** Already acknowledged, not ended, older than 12 hours, not for this guard, or gone: the card is hidden. */
  | { kind: 'GONE'; code: string }
  | { kind: 'OFFLINE' }
  | { kind: 'FAILED'; code: string; requestId?: string };

const GONE = new Set(['INVALID_STATE', 'SHIFT_NOT_FOUND', 'PERMISSION_DENIED', 'NOT_FOUND']);

/** `POST /gate/shift/handovers/:shiftId/acknowledge` with an optional note (0-300). Online only. */
export async function acknowledgeHandover(
  engine: GateEngine,
  h: IncomingHandover,
  note: string,
  ack: typeof gateShiftService.acknowledgeHandover = gateShiftService.acknowledgeHandover,
): Promise<AcknowledgeOutcome> {
  const n = note.trim().slice(0, 300);
  try {
    await ack(h.fromShiftId, n || undefined);
    await handoverInbox.clear(engine);
    return { kind: 'DONE' };
  } catch (e) {
    if (isNetworkError(e)) return { kind: 'OFFLINE' };
    if (e instanceof ApiError && GONE.has(e.code)) {
      await handoverInbox.clear(engine);
      return { kind: 'GONE', code: e.code };
    }
    if (e instanceof ApiError) return { kind: 'FAILED', code: e.code, requestId: e.requestId };
    return { kind: 'FAILED', code: 'UNKNOWN_ERROR' };
  }
}
