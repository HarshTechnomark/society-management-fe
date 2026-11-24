import type { Tone } from '@/components/ui/Chip';
import type {
  CardStatus,
  DeviceStatus,
  IncidentCategory,
  IncidentStatus,
  RoundStatus,
  Severity,
  ShiftStatus,
  SosCategory,
  SosStatus,
} from '@/types/security';

export const DEVICE_LABEL: Record<DeviceStatus, string> = {
  PENDING_PAIRING: 'Waiting to pair',
  ACTIVE: 'Paired',
  REVOKED: 'Revoked',
};
export const DEVICE_TONE: Record<DeviceStatus, Tone> = {
  PENDING_PAIRING: 'warn',
  ACTIVE: 'ok',
  REVOKED: 'neutral',
};

export const SHIFT_LABEL: Record<ShiftStatus, string> = {
  SCHEDULED: 'Scheduled',
  ON_DUTY: 'On duty',
  ENDED: 'Ended',
  MISSED: 'Missed',
  CANCELLED: 'Cancelled',
};
export const SHIFT_TONE: Record<ShiftStatus, Tone> = {
  SCHEDULED: 'info',
  ON_DUTY: 'ok',
  ENDED: 'neutral',
  MISSED: 'bad',
  CANCELLED: 'neutral',
};

export const ROUND_LABEL: Record<RoundStatus, string> = {
  SCHEDULED: 'Scheduled',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  PARTIAL: 'Partial',
  MISSED: 'Missed',
};
export const ROUND_TONE: Record<RoundStatus, Tone> = {
  SCHEDULED: 'info',
  IN_PROGRESS: 'info',
  COMPLETED: 'ok',
  PARTIAL: 'warn',
  MISSED: 'bad',
};

export const OBSERVATION_LABEL: Record<string, string> = {
  ALL_OK: 'All OK',
  LIGHT_NOT_WORKING: 'Light not working',
  DOOR_OPEN: 'Door open',
  WATER_LEAK: 'Water leak',
  SUSPICIOUS_PERSON: 'Suspicious person',
  FIRE_HAZARD: 'Fire hazard',
  OTHER: 'Other',
};
export const INVALID_LABEL: Record<string, string> = {
  OUT_OF_WINDOW: 'Outside the round window',
  TOO_FAR: 'Too far from the checkpoint',
  LOW_ACCURACY: 'Location not accurate',
  CLOCK_SKEW: 'Device clock wrong',
};

export const INCIDENT_LABEL: Record<IncidentStatus, string> = {
  OPEN: 'Open',
  UNDER_REVIEW: 'Under review',
  ACTION_TAKEN: 'Action taken',
  CLOSED: 'Closed',
};
export const INCIDENT_TONE: Record<IncidentStatus, Tone> = {
  OPEN: 'warn',
  UNDER_REVIEW: 'info',
  ACTION_TAKEN: 'info',
  CLOSED: 'ok',
};
/** The PATCH transitions of spec 6.8 (reopen only within 30 days of closing, checked by the server). */
export const NEXT_STATUS: Record<IncidentStatus, IncidentStatus[]> = {
  OPEN: ['UNDER_REVIEW', 'ACTION_TAKEN', 'CLOSED'],
  UNDER_REVIEW: ['ACTION_TAKEN', 'CLOSED'],
  ACTION_TAKEN: ['CLOSED'],
  CLOSED: ['UNDER_REVIEW'],
};

export const SEVERITY_LABEL: Record<Severity, string> = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  CRITICAL: 'Critical',
};
export const SEVERITY_TONE: Record<Severity, Tone> = {
  LOW: 'neutral',
  MEDIUM: 'info',
  HIGH: 'warn',
  CRITICAL: 'bad',
};

export const CATEGORY_LABEL: Record<IncidentCategory, string> = {
  THEFT: 'Theft',
  TRESPASS: 'Trespass',
  FIGHT: 'Fight',
  DAMAGE: 'Damage',
  FIRE: 'Fire',
  MEDICAL: 'Medical',
  SUSPICIOUS_ACTIVITY: 'Suspicious activity',
  LOST_FOUND: 'Lost and found',
  SAFETY_HAZARD: 'Safety hazard',
  OTHER: 'Other',
};

export const SOURCE_LABEL: Record<string, string> = {
  GUARD: 'Guard',
  ADMIN: 'Admin',
  SOS: 'SOS',
  PATROL: 'Patrol',
};

export const SOS_LABEL: Record<SosStatus, string> = {
  RAISED: 'Raised',
  ACKNOWLEDGED: 'Acknowledged',
  RESOLVED: 'Resolved',
  CANCELLED: 'Cancelled',
  FALSE_ALARM: 'False alarm',
};
export const SOS_TONE: Record<SosStatus, Tone> = {
  RAISED: 'bad',
  ACKNOWLEDGED: 'warn',
  RESOLVED: 'ok',
  CANCELLED: 'neutral',
  FALSE_ALARM: 'neutral',
};
export const SOS_CATEGORY_LABEL: Record<SosCategory, string> = {
  MEDICAL: 'Medical',
  FIRE: 'Fire',
  SECURITY: 'Security',
  ELDER: 'Elder care',
  OTHER: 'Other',
};
export const RESPONDER_LABEL: Record<string, string> = { ON_THE_WAY: 'On the way', REACHED: 'Reached' };

export const CARD_LABEL: Record<CardStatus, string> = {
  PENDING_DEPOSIT: 'Deposit pending',
  ISSUED: 'Issued',
  RETURNED: 'Returned',
  LOST: 'Lost',
  BLOCKED: 'Blocked',
  CANCELLED: 'Cancelled',
};
export const CARD_TONE: Record<CardStatus, Tone> = {
  PENDING_DEPOSIT: 'warn',
  ISSUED: 'ok',
  RETURNED: 'neutral',
  LOST: 'bad',
  BLOCKED: 'bad',
  CANCELLED: 'neutral',
};
export const HOLDER_LABEL: Record<string, string> = {
  RESIDENT: 'Resident',
  STAFF: 'Staff',
  VENDOR: 'Vendor',
  GUARD: 'Guard',
  OTHER: 'Other',
};

/** "29:41" from seconds. */
export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Rupees text to paise; null when not a valid amount. */
export function toPaise(text: string): number | null {
  const t = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

/** Monday (YYYY-MM-DD, India) of the week of `date`. */
export function weekStart(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day);
  return d.toISOString().slice(0, 10);
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** India date (YYYY-MM-DD) of an instant. */
export const istDate = (iso: string) => new Date(Date.parse(iso) + 330 * 60000).toISOString().slice(0, 10);

/** `HH:MM` checks for patrol plan start times (spec 8.6.3). */
export const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** The smallest gap between consecutive start times, wrapping past midnight; null for one start time. */
export function smallestGap(times: string[]): number | null {
  const m = [...new Set(times)].map(minutesOf).sort((a, b) => a - b);
  if (m.length < 2) return null;
  let gap = m[0] + 1440 - m[m.length - 1];
  for (let i = 1; i < m.length; i++) gap = Math.min(gap, m[i] - m[i - 1]);
  return gap;
}
