/**
 * Mobile and vehicle rules of module 17 (BR-17-14, BR-17-15, BR-17-59), used before sending and for the offline
 * blacklist match (BR-27-48, BR-27-60, BR-27-67). Same results as the server's `normaliseMobile`, `normaliseVehicle`
 * and `maskMobile`.
 */
export const MOBILE_RE = /^[6-9]\d{9}$/;
export const VEHICLE_RE = /^[A-Z0-9]{4,12}$/;

/** 10 digits (drops spaces, `-`, `( )`, `+91`, `91`, a leading 0), or null when it is not a valid Indian mobile. */
export function normaliseMobile(input: string | null | undefined): string | null {
  if (input === null || input === undefined) return null;
  let s = String(input).replace(/[\s()-]/g, '');
  if (s.startsWith('+91')) s = s.slice(3);
  else if (s.length === 12 && s.startsWith('91')) s = s.slice(2);
  else if (s.length === 11 && s.startsWith('0')) s = s.slice(1);
  return MOBILE_RE.test(s) ? s : null;
}

/** Upper case without spaces and `-` (`MH12AB1234`), or null when it does not look like a number plate. */
export function normaliseVehicle(input: string | null | undefined): string | null {
  if (input === null || input === undefined) return null;
  const s = String(input).toUpperCase().replace(/[\s-]/g, '');
  return VEHICLE_RE.test(s) ? s : null;
}

/** `98XXXXX678` (BR-17-59). Lists, the logbook and the outbox display never show a full number (BR-27-67). */
export function maskMobile(m: string | null | undefined): string | null {
  if (!m) return null;
  const d = normaliseMobile(m) ?? m.replace(/\D/g, '');
  if (d.length < 5) return 'XXXXXXXXXX';
  return `${d.slice(0, 2)}XXXXX${d.slice(-3)}`;
}
