#!/usr/bin/env node
/**
 * Guard console texts (spec 27 BR-27-64: first screen at most 250 KB gzip). The console host bundles only the
 * messages its code uses, not every key of the app:
 *
 *   public/gate-i18n/<locale>.json = every `gate.*` key, plus every other key that a module reachable from
 *   `src/app/(gate)` (and the root layout) names: a quoted key ('tab.home'), or a key prefix of a template or
 *   concatenation (`gate.code.${code}`, 'staff.status.' + s).
 *
 * Run `node scripts/gate-messages.mjs` after changing messages or gate code; `src/lib/i18n/gateBundle.test.ts` fails
 * while the files are out of date or a gate module names a key the bundle lacks.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const LOCALES = ['en-IN', 'hi-IN', 'mr-IN', 'gu-IN'];
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'src');
const EXT = ['.tsx', '.ts', '.jsx', '.js', '.mjs'];

const readJson = p => JSON.parse(readFileSync(p, 'utf8'));
export const fullMessages = locale => readJson(join(ROOT, 'messages', `${locale}.json`));

function resolveImport(from, spec) {
  let base;
  if (spec.startsWith('@/')) base = join(SRC, spec.slice(2));
  else if (spec.startsWith('.')) base = resolve(dirname(from), spec);
  else return null; // a package
  const tries = [base, ...EXT.map(e => base + e), ...EXT.map(e => join(base, 'index' + e))];
  for (const p of tries) if (existsSync(p) && statSync(p).isFile() && EXT.some(e => p.endsWith(e))) return p;
  return null;
}

const IMPORT_RE =
  /(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|import\s+['"]([^'"]+)['"]/g;

/** Source files a gate page can load: imports followed from the gate route group and the root layout. */
export function gateModules() {
  const entries = [join(SRC, 'app', 'layout.tsx')];
  const walk = dir => {
    for (const name of readdirSafe(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(tsx|ts)$/.test(name) && !/\.test\./.test(name)) entries.push(p);
    }
  };
  walk(join(SRC, 'app', '(gate)'));
  const seen = new Set();
  const stack = [...entries];
  while (stack.length) {
    const f = stack.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    const code = readFileSync(f, 'utf8');
    for (const m of code.matchAll(IMPORT_RE)) {
      const line = code.slice(m.index, m.index + 12);
      if (/^import\s+type\s/.test(line) || /^export\s+type\s/.test(line)) continue;
      const r = resolveImport(f, m[1] ?? m[2] ?? m[3]);
      if (r && !/\.test\./.test(r) && !r.includes('/src/test/')) stack.push(r);
    }
  }
  return [...seen].sort();
}

function readdirSafe(dir) {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

/** Keys (exact) and key prefixes a source names. */
export function keysNamed(code, allKeys) {
  const exact = new Set();
  const prefixes = new Set();
  for (const m of code.matchAll(/['"`]([a-zA-Z][\w-]*(?:\.[\w-]+)+)['"`]/g))
    if (allKeys.has(m[1])) exact.add(m[1]);
  // `a.b.${x}` and 'a.b.' + x
  for (const m of code.matchAll(/`([a-zA-Z][\w-]*(?:\.[\w-]+)*\.)\$\{/g)) prefixes.add(m[1]);
  for (const m of code.matchAll(/['"]([a-zA-Z][\w-]*(?:\.[\w-]+)*\.)['"]\s*\+/g)) prefixes.add(m[1]);
  return { exact, prefixes };
}

/** Every key the gate bundle needs, in en-IN order. */
export function gateKeys(files = gateModules()) {
  const en = fullMessages('en-IN');
  const all = Object.keys(en);
  const allKeys = new Set(all);
  const want = new Set(all.filter(k => k.startsWith('gate.')));
  const prefixes = new Set();
  for (const f of files) {
    const { exact, prefixes: p } = keysNamed(readFileSync(f, 'utf8'), allKeys);
    exact.forEach(k => want.add(k));
    p.forEach(x => prefixes.add(x));
  }
  for (const k of all) for (const p of prefixes) if (k.startsWith(p)) want.add(k);
  return all.filter(k => want.has(k));
}

/** The gate message file of a locale (same key order as en-IN; keys a locale lacks are left out). */
export function gateMessages(locale, keys = gateKeys()) {
  const m = fullMessages(locale);
  return Object.fromEntries(keys.filter(k => k in m).map(k => [k, m[k]]));
}

/**
 * In `public/` at a stable address: English is bundled from there, the other three are fetched when chosen and
 * precached by the service worker on the gate host (an offline language switch at shift change works).
 */
export const GATE_TEXT_DIR = join(ROOT, 'public', 'gate-i18n');
export const gateFile = locale => join(GATE_TEXT_DIR, `${locale}.json`);
export const serialise = obj => JSON.stringify(obj, null, 2) + '\n';

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const keys = gateKeys();
  mkdirSync(GATE_TEXT_DIR, { recursive: true });
  for (const l of LOCALES) writeFileSync(gateFile(l), serialise(gateMessages(l, keys)));
  console.log(`public/gate-i18n: ${keys.length} of ${Object.keys(fullMessages('en-IN')).length} keys`);
}
