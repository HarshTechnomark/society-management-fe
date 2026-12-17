/**
 * Incident report rules without UI (spec 27 F14; module 17 8.9): the 10 categories and 4 severities, field checks
 * that match the server (title 5-150, description 10-4000, `occurredAt` at most 5 minutes ahead and 30 days back,
 * a place, up to 10 flats and 5 photos), and the in-memory prefill handed over by the 5.9 one-tap offers
 * (`incidentOffer(view)` → `incidentDraft.set(body)` → open `/gate/incident`). Never stored, never in the URL.
 */
import type { IncidentCategory, IncidentCreateBody, Severity } from '@/types/gate';

export const INCIDENT_CATEGORIES: IncidentCategory[] = [
  'THEFT',
  'TRESPASS',
  'FIGHT',
  'DAMAGE',
  'FIRE',
  'MEDICAL',
  'SUSPICIOUS_ACTIVITY',
  'LOST_FOUND',
  'SAFETY_HAZARD',
  'OTHER',
];
export const SEVERITIES: Severity[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
export const MAX_PHOTOS = 5;
export const MAX_FLATS = 10;
const AHEAD_MS = 5 * 60_000;
const BACK_MS = 30 * 24 * 3_600_000;

export interface IncidentForm {
  category: IncidentCategory | null;
  severity: Severity;
  title: string;
  description: string;
  /** ISO instant, or null when the input is not a time. */
  occurredAt: string | null;
  atGate: boolean;
  locationText: string;
  unitIds: number[];
}

export type IncidentField = 'category' | 'title' | 'description' | 'occurredAt' | 'location' | 'unitIds';

/** Field → problem (a `gate.safety.incident.err.*` suffix). Empty when the form can be sent. */
export function incidentErrors(
  f: IncidentForm,
  nowMs: number,
  hasGate: boolean,
): Partial<Record<IncidentField, string>> {
  const e: Partial<Record<IncidentField, string>> = {};
  if (!f.category) e.category = 'category';
  const title = f.title.trim().length;
  if (title < 5 || title > 150) e.title = 'title';
  const desc = f.description.trim().length;
  if (desc < 10 || desc > 4000) e.description = 'description';
  const at = f.occurredAt ? Date.parse(f.occurredAt) : NaN;
  if (Number.isNaN(at)) e.occurredAt = 'time';
  else if (at > nowMs + AHEAD_MS) e.occurredAt = 'future';
  else if (at < nowMs - BACK_MS) e.occurredAt = 'tooOld';
  const placeText = f.locationText.trim().length;
  if (!(f.atGate && hasGate) && (placeText < 1 || placeText > 150)) e.location = 'location';
  if (f.unitIds.length > MAX_FLATS) e.unitIds = 'flats';
  return e;
}

/** The `INCIDENT_CREATE` payload of a valid form (`clientEventId` is filled by the engine). */
export function incidentBody(f: IncidentForm, gateNodeId: number | null): IncidentCreateBody {
  const place =
    f.atGate && gateNodeId ? { locationNodeId: gateNodeId } : { locationText: f.locationText.trim() };
  return {
    clientEventId: '',
    title: f.title.trim(),
    category: f.category ?? 'OTHER',
    severity: f.severity,
    description: f.description.trim(),
    occurredAt: f.occurredAt ?? new Date().toISOString(),
    ...place,
    ...(f.unitIds.length ? { involvedUnitIds: f.unitIds } : {}),
  };
}

/** A form filled from an offer body (5.9) or empty. */
export function formFrom(prefill: IncidentCreateBody | null, nowIso: string, hasGate: boolean): IncidentForm {
  return {
    category: prefill?.category ?? null,
    severity: prefill?.severity ?? 'MEDIUM',
    title: prefill?.title ?? '',
    description: prefill?.description ?? '',
    occurredAt: prefill?.occurredAt ?? nowIso,
    atGate: prefill?.locationText ? false : hasGate,
    locationText: prefill?.locationText ?? '',
    unitIds: prefill?.involvedUnitIds ?? [],
  };
}

let draft: IncidentCreateBody | null = null;

/** The one-tap offer handed to the Incident screen (memory only, read once). */
export const incidentDraft = {
  set(body: IncidentCreateBody) {
    draft = body;
  },
  peek: (): IncidentCreateBody | null => draft,
  clear() {
    draft = null;
  },
};
