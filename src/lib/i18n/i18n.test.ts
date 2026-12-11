import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { formatMessage, messageArgs } from './format';
import { loadLocale, setUiLocale, t, translate } from './index';
import { localeStore, resolveLocale, UI_LOCALES } from './locale';

const read = (f: string) => JSON.parse(readFileSync(join(process.cwd(), 'messages', f), 'utf8'));
const en: Record<string, string> = read('en-IN.json');
const allow: string[] = read('untranslated.allow.json');

afterEach(() => localeStore.set('en-IN'));

describe('message formatting', () => {
  it('inserts values and formats numbers with Indian grouping', () => {
    expect(formatMessage('Hello {name}', { name: 'Priya' })).toBe('Hello Priya');
    expect(formatMessage('{n} flats', { n: 125000 })).toBe('1,25,000 flats');
    expect(formatMessage('Missing {x}.')).toBe('Missing .');
  });

  it('picks plural branches with Intl.PluralRules, exact matches first', () => {
    const m = '{count, plural, =0 {No bills} one {# bill} other {# bills}}';
    expect(formatMessage(m, { count: 0 })).toBe('No bills');
    expect(formatMessage(m, { count: 1 })).toBe('1 bill');
    expect(formatMessage(m, { count: 1200 })).toBe('1,200 bills');
    // Hindi: 0 and 1 are "one"
    expect(formatMessage('{count, plural, one {# बिल} other {# बिल्स}}', { count: 1 }, 'hi-IN')).toBe(
      '1 बिल',
    );
  });

  it('supports select and nested arguments', () => {
    const m = '{kind, select, OWNER {Owner of {unit}} other {Member}}';
    expect(formatMessage(m, { kind: 'OWNER', unit: 'B-1204' })).toBe('Owner of B-1204');
    expect(formatMessage(m, { kind: 'X' })).toBe('Member');
    expect(messageArgs(m)).toEqual(['kind', 'unit']);
  });
});

describe('translations (spec 11.15)', () => {
  it('falls back to English for a missing key and to the key when unknown', () => {
    expect(translate('tab.home', undefined, 'hi-IN')).toBe('Home'); // hi-IN not loaded yet
    expect(t('nope.key' as 'tab.home')).toBe('nope.key');
  });

  it('switches the language once its file is loaded', async () => {
    await setUiLocale('mr-IN');
    expect(t('tab.pay')).toBe('भरणा');
    expect(t('switcher.pending', { count: 2 })).toBe('2 अभ्यागत प्रतीक्षेत');
    await loadLocale('gu-IN');
    expect(translate('tab.help', undefined, 'gu-IN')).toBe('મદદ');
  });

  it('resolves the language (BR-25-24)', () => {
    expect(resolveLocale(null, 'hi-IN', 'en-IN')).toBe('hi-IN');
    expect(resolveLocale('ta-IN', undefined, 'gu-IN')).toBe('gu-IN');
    expect(resolveLocale(null, undefined)).toBe('en-IN');
  });
});

describe('message file parity (T25-53)', () => {
  const others = UI_LOCALES.filter(l => l !== 'en-IN');

  it.each(others)('%s has every en-IN key (except messages/untranslated.allow.json)', locale => {
    const m: Record<string, string> = read(`${locale}.json`);
    const missing = Object.keys(en).filter(k => !(k in m) && !allow.includes(k));
    expect(missing).toEqual([]);
  });

  it.each(others)('%s has no key that en-IN lacks and uses the same arguments', locale => {
    const m: Record<string, string> = read(`${locale}.json`);
    expect(Object.keys(m).filter(k => !(k in en))).toEqual([]);
    const wrong = Object.keys(m).filter(k => messageArgs(m[k]).join() !== messageArgs(en[k]).join());
    expect(wrong).toEqual([]);
  });

  it('keeps the allow-list to real keys', () => {
    expect(allow.filter(k => !(k in en))).toEqual([]);
  });

  it('has the namespaces the shell needs in every language', () => {
    for (const ns of ['tab.', 'banner.', 'offline.', 'push.', 'errors.', 'states.', 'switcher.'])
      expect(
        Object.keys(en).some(k => k.startsWith(ns)),
        ns,
      ).toBe(true);
  });
});
