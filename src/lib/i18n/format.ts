/**
 * A small ICU-like message formatter (spec 11.15; no `next-intl`, see `src/components/resident/README.md`):
 * - `{name}` inserts a value (numbers are formatted with the locale's Indian grouping);
 * - `{count, plural, =0 {No bills} one {# bill} other {# bills}}` picks a branch with `Intl.PluralRules`, exact `=n`
 *   branches first; `#` inside a branch is the formatted number;
 * - `{kind, select, OWNER {Owner} other {Member}}` picks a branch by value;
 * - `'{'` is not special: messages never need literal braces.
 * Amounts are never put inside messages (BR-25-14): screens render `MoneyText` next to the text.
 */
export type MessageValues = Record<string, string | number | null | undefined>;

interface Arg {
  name: string;
  kind: 'plural' | 'select' | null;
  branches: Record<string, string>;
}

/** Index of the `}` that closes the `{` at `open`. */
function closing(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === '{') depth++;
    else if (s[i] === '}' && --depth === 0) return i;
  }
  return -1;
}

function parseArg(body: string): Arg {
  const first = body.indexOf(',');
  if (first < 0) return { name: body.trim(), kind: null, branches: {} };
  const name = body.slice(0, first).trim();
  const rest = body.slice(first + 1);
  const second = rest.indexOf(',');
  const kind = rest.slice(0, second < 0 ? undefined : second).trim();
  if ((kind !== 'plural' && kind !== 'select') || second < 0) return { name, kind: null, branches: {} };
  const branches: Record<string, string> = {};
  const src = rest.slice(second + 1);
  let i = 0;
  while (i < src.length) {
    const open = src.indexOf('{', i);
    if (open < 0) break;
    const key = src.slice(i, open).trim();
    const end = closing(src, open);
    if (end < 0 || !key) break;
    branches[key] = src.slice(open + 1, end);
    i = end + 1;
  }
  return { name, kind, branches };
}

const numberFormats = new Map<string, Intl.NumberFormat>();
const pluralRules = new Map<string, Intl.PluralRules>();
function nf(locale: string) {
  let f = numberFormats.get(locale);
  if (!f) numberFormats.set(locale, (f = new Intl.NumberFormat(locale, { numberingSystem: 'latn' })));
  return f;
}
function pr(locale: string) {
  let r = pluralRules.get(locale);
  if (!r) pluralRules.set(locale, (r = new Intl.PluralRules(locale)));
  return r;
}

const show = (v: MessageValues[string], locale: string) =>
  v == null ? '' : typeof v === 'number' ? nf(locale).format(v) : String(v);

export function formatMessage(template: string, values: MessageValues = {}, locale = 'en-IN'): string {
  let out = '';
  let i = 0;
  while (i < template.length) {
    const open = template.indexOf('{', i);
    if (open < 0) {
      out += template.slice(i);
      break;
    }
    out += template.slice(i, open);
    const end = closing(template, open);
    if (end < 0) {
      out += template.slice(open);
      break;
    }
    const arg = parseArg(template.slice(open + 1, end));
    const v = values[arg.name];
    if (arg.kind === 'plural') {
      const n = Number(v ?? 0);
      const branch = arg.branches[`=${n}`] ?? arg.branches[pr(locale).select(n)] ?? arg.branches.other ?? '';
      out += formatMessage(branch.replace(/#/g, nf(locale).format(n)), values, locale);
    } else if (arg.kind === 'select') {
      const branch = arg.branches[String(v)] ?? arg.branches.other ?? '';
      out += formatMessage(branch, values, locale);
    } else out += show(v, locale);
    i = end + 1;
  }
  return out;
}

/** Argument names a message uses (`{name}`, `{count, plural, …}`), for the parity check. */
export function messageArgs(template: string): string[] {
  const names = new Set<string>();
  let i = 0;
  while (i < template.length) {
    const open = template.indexOf('{', i);
    if (open < 0) break;
    const end = closing(template, open);
    if (end < 0) break;
    const arg = parseArg(template.slice(open + 1, end));
    names.add(arg.name);
    for (const b of Object.values(arg.branches)) messageArgs(b).forEach(n => names.add(n));
    i = end + 1;
  }
  return [...names].sort();
}
