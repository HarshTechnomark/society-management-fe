/**
 * SOS takeover rules without I/O (spec 27 F11, BR-27-51, BR-27-58, BR-27-61, BR-17-43). The watcher polls
 * `GET /gate/sos/active` and asks `sosView` what to show:
 * - an alert still RAISED (not acknowledged here yet, not raised from this tablet) takes over the screen and sounds
 *   the alarm until someone acknowledges it;
 * - an alert this guard acknowledged stays open as the SOS card (responder status, resolve) until resolved or
 *   closed; other open alerts are listed in the pinned SOS line.
 */
import type { SosActiveItem } from '@/services/gate/safety.service';

/** Poll interval (BE D21): 10 s, 5 s while an SOS is open on screen. */
export const SOS_POLL_MS = 10_000;
export const SOS_POLL_OPEN_MS = 5_000;
/** BR-27-58: the alarm re-sounds every 30 seconds while the alert is still RAISED. */
export const ALARM_RESOUND_MS = 30_000;
export const VIBRATE_PATTERN = [600, 300, 600];

export interface SosLocal {
  /** Signed-in guard (`acknowledgedByUserId` check for the responder buttons). */
  myUserId: number | null;
  /** Alerts acknowledged on this tablet whose ack is still queued or just sent (the list may lag a poll). */
  ackedHere: ReadonlySet<number>;
  /** Alerts raised from this tablet: they open no takeover and sound no alarm. */
  raisedHere: ReadonlySet<number>;
  /** Alerts closed on this tablet (resolved, or the card closed by the guard). */
  closedHere: ReadonlySet<number>;
  /** The card the guard opened from the SOS line (or that stays open after acknowledge). */
  openId: number | null;
}

export interface SosView {
  /** The alert shown full screen, or null. */
  current: SosActiveItem | null;
  /** True when `current` must stay (RAISED, not handled here): no Close button. */
  forced: boolean;
  /** Play the alarm (BR-27-58). */
  alarm: boolean;
  /** Open alerts not on screen (the pinned SOS line). */
  others: SosActiveItem[];
}

/** RAISED and not acknowledged or raised here. */
export const isRinging = (a: SosActiveItem, l: Pick<SosLocal, 'ackedHere' | 'raisedHere' | 'closedHere'>) =>
  a.status === 'RAISED' && !l.ackedHere.has(a.id) && !l.raisedHere.has(a.id) && !l.closedHere.has(a.id);

/** Responder buttons only for the guard who acknowledged (BR-17-43). */
export const isMine = (a: SosActiveItem, myUserId: number | null, ackedHere: ReadonlySet<number>) =>
  (myUserId !== null && a.acknowledgedByUserId === myUserId) ||
  (a.status === 'RAISED' && ackedHere.has(a.id));

export function sosView(list: readonly SosActiveItem[], l: SosLocal): SosView {
  const open = list.filter(a => !l.closedHere.has(a.id));
  // oldest ringing alert first: it has waited longest
  const ringing = open
    .filter(a => isRinging(a, l))
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const opened = l.openId !== null ? (open.find(a => a.id === l.openId) ?? null) : null;
  const current = ringing[0] ?? opened;
  return {
    current,
    forced: !!current && ringing.length > 0 && current.id === ringing[0].id,
    alarm: ringing.length > 0,
    others: open.filter(a => a.id !== current?.id),
  };
}

/** Where the SOS is: flat (tower, floor) or place. */
export function sosPlace(
  a: Pick<SosActiveItem, 'unitLabel' | 'buildingName' | 'floor' | 'locationName'>,
): string {
  if (a.unitLabel) return [a.unitLabel, a.buildingName].filter(Boolean).join(' · ');
  return a.locationName ?? '';
}

/** Resolve note (module 17: 3 to 1000 characters). */
export const resolveNoteValid = (note: string) => note.trim().length >= 3 && note.trim().length <= 1000;
