/**
 * Module 20 FE-D guard console helpers (spec 8.23, 8.24, BR-20-24 … 29): the warnings on a person card, the
 * outcome banner of an entry, and the in-memory queue of entries that could not reach the server.
 */
import { clockIST } from '@/components/amenities/resident/format';
import { ApiError } from '@/lib/apiClient';
import type { EntryResult, GateEntryInput, GatePerson } from '@/types/staff';
import { BLOCK_REASON_LABEL, VERIFICATION_CHIP, staffError } from '../format';

export const GATE_STAFF_PATH = '/gate/staff';
/** BR-20-33: the console asks for a fresh code every 50 seconds. */
export const CODE_REFRESH_MS = 50_000;
/** Inside now refreshes once a minute (and after every Mark out). */
export const INSIDE_REFRESH_MS = 60_000;
/** Queued entries are sent again this often while the console is offline. */
export const RETRY_MS = 30_000;
/**
 * `'NONE'` when nothing is scheduled today, else null. The spec has no "outside the slot" warning: whether a person
 * may enter is the server's `canEnter` / `blockReason`.
 */
export function scheduleWarning(schedule: GatePerson['todaySchedule']): 'NONE' | null {
  return schedule.some(s => s.from && s.to) ? null : 'NONE';
}

export type Warning = { tone: 'bad' | 'warn' | 'info'; text: string };

/** Every warning the guard should read before tapping In (5.4): block, absence, verification, schedule. */
export function cardWarnings(p: GatePerson): Warning[] {
  const w: Warning[] = [];
  if (p.blockReason === 'BLACKLISTED' || p.status === 'BLACKLISTED')
    w.push({ tone: 'bad', text: 'Blacklisted. Do not allow entry.' });
  else if (p.blockReason === 'VERIFICATION_REQUIRED')
    w.push({ tone: 'warn', text: 'Police verification is not done. Let in only with a reason.' });
  else if (p.blockReason)
    w.push({ tone: 'warn', text: `${BLOCK_REASON_LABEL[p.blockReason]}. Do not allow entry.` });
  if (p.onAbsenceToday) w.push({ tone: 'info', text: 'A flat said this help is away today.' });
  if (!p.insideNow && !p.blockReason) {
    if (scheduleWarning(p.todaySchedule) === 'NONE')
      w.push({ tone: 'info', text: p.personType === 'STAFF' ? 'No shift today.' : 'Not scheduled today.' });
  }
  if (p.verificationStatus === 'EXPIRED' || p.verificationStatus === 'REJECTED')
    w.push({
      tone: 'warn',
      text: `Police verification ${VERIFICATION_CHIP[p.verificationStatus][0].toLowerCase()}.`,
    });
  return w;
}

export type Outcome = { tone: 'ok' | 'warn' | 'bad'; title: string; text?: string };

/** "Sunita Pawar entered at 08:02", with late minutes, offline capture and replay notes. */
export function entryOutcome(name: string, r: EntryResult): Outcome {
  const at = clockIST(r.direction === 'IN' ? r.inAt : (r.outAt ?? r.inAt));
  const notes: string[] = [];
  if (r.replayed) notes.push('Already recorded earlier.');
  if (r.isOfflineCapture) notes.push('Recorded with the time it happened.');
  if (r.lateMinutes != null && r.lateMinutes > 0) notes.push(`${r.lateMinutes} minutes late for the shift.`);
  if (r.notifiedUnits > 0)
    notes.push(r.notifiedUnits === 1 ? '1 flat told.' : `${r.notifiedUnits} flats told.`);
  return {
    tone: 'ok',
    title: `${name} ${r.direction === 'IN' ? 'entered' : 'left'} at ${at}`,
    text: notes.join(' ') || undefined,
  };
}

/** The API could not be reached (no answer at all). */
export const isOffline = (e: unknown) => e instanceof ApiError && e.status === 0;

/** The blacklist reason the API returns for the guard (`errors[0].message` of PERSON_BLACKLISTED). */
export function blockedReason(e: unknown): string | null {
  if (!(e instanceof ApiError) || e.code !== 'PERSON_BLACKLISTED') return null;
  const m = e.errors?.[0]?.message;
  return m && m.trim() ? m : null;
}

export const gateError = (e: unknown) => staffError(e);

/** An entry kept on this console until the server answers (BR-20-28/29: same `clientEventId`, original time). */
export interface QueuedEntry {
  body: GateEntryInput & { occurredAt: string };
  name: string;
}

/**
 * Entries that hit a network error, kept in memory for this tab only (module 27 keeps the encrypted offline queue).
 * `flush` sends them in order and keeps the ones that still cannot reach the server.
 */
export class EntryQueue {
  items: QueuedEntry[] = [];
  add(e: QueuedEntry) {
    if (!this.items.some(x => x.body.clientEventId === e.body.clientEventId)) this.items.push(e);
  }
  get size() {
    return this.items.length;
  }
  async flush(send: (b: GateEntryInput) => Promise<EntryResult>): Promise<{
    sent: { entry: QueuedEntry; result: EntryResult }[];
    failed: { entry: QueuedEntry; error: unknown }[];
  }> {
    const sent: { entry: QueuedEntry; result: EntryResult }[] = [];
    const failed: { entry: QueuedEntry; error: unknown }[] = [];
    const keep: QueuedEntry[] = [];
    for (const entry of this.items) {
      try {
        sent.push({ entry, result: await send(entry.body) });
      } catch (error) {
        if (isOffline(error)) keep.push(entry);
        else failed.push({ entry, error });
      }
    }
    this.items = keep;
    return { sent, failed };
  }
}
