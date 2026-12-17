/**
 * The guard console bundles only its own texts (spec 27 BR-27-64): `public/gate-i18n/<locale>.json`, made by
 * `node scripts/gate-messages.mjs`. These tests fail while the files are out of date, or when a module the console
 * loads names a key the bundle lacks (the console would show the key instead of the text).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { formatMessage } from './format';
import {
  fullMessages,
  gateFile,
  gateKeys,
  gateMessages,
  gateModules,
  keysNamed,
  LOCALES,
  serialise,
} from '../../../scripts/gate-messages.mjs';

const files = gateModules();
const keys = gateKeys(files);
const bundle = (locale: string): Record<string, string> => JSON.parse(readFileSync(gateFile(locale), 'utf8'));
const allow: string[] = JSON.parse(readFileSync('messages/untranslated.allow.json', 'utf8'));

describe('guard console message bundle (BR-27-64)', () => {
  it('follows the gate route group and the console code, not the whole app', () => {
    expect(files.some(f => f.includes('/components/gate/shell/GateShell.tsx'))).toBe(true);
    expect(files.some(f => f.includes('/components/resident/'))).toBe(false);
    expect(keys.length).toBeLessThan(Object.keys(fullMessages('en-IN')).length / 2);
  });

  it.each(LOCALES)('public/gate-i18n/%s.json is up to date (run node scripts/gate-messages.mjs)', locale => {
    expect(readFileSync(gateFile(locale), 'utf8')).toBe(serialise(gateMessages(locale, keys)));
  });

  it('every key a console module names is in the bundle, in all 4 languages', () => {
    const en = bundle('en-IN');
    const all = new Set(Object.keys(fullMessages('en-IN')));
    const outside: string[] = [];
    for (const f of files) {
      const { exact, prefixes } = keysNamed(readFileSync(f, 'utf8'), all);
      for (const k of exact) if (!(k in en)) outside.push(`${f}: ${k}`);
      for (const p of prefixes)
        for (const k of all) if (k.startsWith(p) && !(k in en)) outside.push(`${f}: ${k} (${p}…)`);
    }
    expect(outside).toEqual([]);
    for (const locale of LOCALES.filter(l => l !== 'en-IN')) {
      const m = bundle(locale);
      expect(
        Object.keys(en).filter(k => !(k in m) && !allow.includes(k)),
        locale,
      ).toEqual([]);
    }
  });

  it('the console registers only its bundle; languages are fetched from /gate-i18n', async () => {
    vi.resetModules();
    const i18n = await import('./index');
    await import('./gateMessages');
    expect(i18n.t('gate.visitor.title')).toBe(bundle('en-IN')['gate.visitor.title']);
    expect(i18n.t('pay.links.invoices')).toBe('pay.links.invoices'); // a resident key is not shipped
    // Hindi is fetched from its stable address (precached by the service worker for offline use)
    const fetched: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      fetched.push(url);
      return new Response(readFileSync(gateFile(url.split('/').pop()!.replace('.json', '')), 'utf8'), {
        status: 200,
      });
    });
    await i18n.setUiLocale('hi-IN');
    expect(fetched).toEqual(['/gate-i18n/hi-IN.json']);
    expect(i18n.t('gate.visitor.title')).toBe(bundle('hi-IN')['gate.visitor.title']);
    // offline without a cached copy: English stays, nothing breaks
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('offline');
    });
    await i18n.setUiLocale('mr-IN');
    expect(i18n.t('gate.visitor.title')).toBe(bundle('en-IN')['gate.visitor.title']);
    vi.unstubAllGlobals();
    i18n.localeStore.set('en-IN');
    // the full set wins when both are loaded (server, a host with both apps)
    await import('./fullMessages');
    expect(i18n.t('pay.links.invoices')).toBe(fullMessages('en-IN')['pay.links.invoices']);
    vi.resetModules();
  });

  it('counts of gate entries use plural forms, never "1 entries" (browser test B3)', () => {
    const en = bundle('en-IN');
    expect(formatMessage(en['gate.records.fail.paperHint'], { count: 1 })).toMatch(/^1 entry is older/);
    expect(formatMessage(en['gate.records.fail.paperHint'], { count: 3 })).toMatch(/^3 entries are older/);
    const line = (events: number) =>
      formatMessage(en['gate.records.sync.batchLine'], { events, applied: 1, conflicts: 0, rejected: 0 });
    expect(line(1)).toMatch(/^1 entry ·/);
    expect(line(2)).toMatch(/^2 entries ·/);
    for (const l of LOCALES)
      for (const k of ['gate.records.fail.paperHint', 'gate.records.sync.batchLine'])
        expect(bundle(l)[k], `${l} ${k}`).toContain(', plural,');
  });
});
