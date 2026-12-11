/**
 * Dark theme (module 25 browser test, bug 2): `applyPreferences` sets `html[data-theme]`, and `globals.css` must have
 * dark tokens for `dark` and for `system` under `prefers-color-scheme: dark` (jsdom does not apply CSS, so the
 * stylesheet is checked as text).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { preferencesRaw } from '@/test/residentFixtures';
import type { Preferences } from '@/types/resident';
import { applyPreferences } from './preferences';

const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');

describe('dark theme', () => {
  it('sets data-theme from the preference', () => {
    applyPreferences({ ...(preferencesRaw() as unknown as Preferences), themeMode: 'DARK' });
    expect(document.documentElement.dataset.theme).toBe('dark');
    applyPreferences({ ...(preferencesRaw() as unknown as Preferences), themeMode: 'SYSTEM' });
    expect(document.documentElement.dataset.theme).toBe('system');
  });

  it('globals.css has dark tokens for Dark and for Same as phone', () => {
    expect(css).toMatch(/html\[data-theme='dark'\] \{[^}]*color-scheme: dark;[^}]*--ink: #ece6da;/);
    const media = css.slice(css.indexOf('@media (prefers-color-scheme: dark)'));
    expect(media).toMatch(/html\[data-theme='system'\] \{[^}]*--ink: #ece6da;/);
    expect(media).toMatch(/html\[data-theme='system'\] body \{/);
    // the white glass and navy text written as fixed utilities follow the theme too
    expect(css).toContain(`html[data-theme='dark'] [class~='bg-white/60']`);
    expect(css).toContain(`html[data-theme='dark'] [class~='text-navy']`);
  });

  it('Extra large text keeps the tab labels and the header readable on a phone (bug 11)', () => {
    expect(css).toMatch(
      /html\[data-text-size='XLARGE'\] \[data-testid='resident-tabbar'\] a \{\s*font-size: 12\.5px;/,
    );
    expect(css).toMatch(/html\[data-text-size='XLARGE'\] \[data-header-title\] \{\s*flex-basis: 100%;/);
  });

  it('dark theme also covers the phone header and fixed status text without a background (re-check bug E)', () => {
    expect(css).toContain(`html[data-theme='dark'] [class~='bg-[rgba(251,247,240,0.92)]']`);
    expect(css).toContain(`html[data-theme='system'] [class~='text-[#14583a]']:not([class*='bg-'])`);
  });
});
