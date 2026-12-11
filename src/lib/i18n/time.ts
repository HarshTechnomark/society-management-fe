/**
 * Times in the four app languages look the same (module 25 browser test): Latin digits (BR-25-14, 11.15) and the
 * 12-hour mark written "am" / "pm" in every language (ICU writes "pm" for English and Hindi but "PM" for Marathi and
 * Gujarati).
 */
const LATIN_DAY_PERIOD = /^[AaPp]\.?\s?[Mm]\.?$/;

/** Formats `d` with `f`, writing a Latin "AM" / "PM" as "am" / "pm". */
export function formatWithDayPeriod(f: Intl.DateTimeFormat, d: Date): string {
  return f
    .formatToParts(d)
    .map(p => (p.type === 'dayPeriod' && LATIN_DAY_PERIOD.test(p.value) ? p.value.toLowerCase() : p.value))
    .join('');
}

/** `Intl.DateTimeFormat` with Latin digits and the same "am" / "pm" in every language. */
export function timeFormat(
  locale: string,
  opts: Intl.DateTimeFormatOptions,
): { format: (d: Date) => string } {
  const f = new Intl.DateTimeFormat(locale, { numberingSystem: 'latn', ...opts });
  return { format: d => formatWithDayPeriod(f, d) };
}
