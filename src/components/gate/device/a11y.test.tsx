/**
 * 27.8 accessibility pass (spec 27 BR-27-63, BR-27-57, T27-43), the parts a unit test can check:
 * - every button, link and form field of the console screens has an accessible name (TalkBack);
 * - the strip's sync status and the banners are live regions;
 * - text contrast of every theme: 4.5:1 (WCAG AA) in Day and Night, 7:1 in High contrast (AAA), from `gate.css`.
 * Focus order, the 48 px size on a real screen and TalkBack itself are checked by hand (see the README).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi, navigationMock, ok } from '@/test/helpers';
import { FailureQueueScreen } from '@/components/gate/records/FailureQueueScreen';
import { SyncStatusScreen } from '@/components/gate/records/SyncStatusScreen';
import { GateHome, resetHomeSummary } from '../home/GateHome';
import { renderGate } from '../home/testing';
import { EmergencyContactsScreen } from './EmergencyContactsScreen';
import { SettingsScreen } from './SettingsScreen';

vi.mock('next/navigation', () => navigationMock());

const summary = {
  gateNodeId: 77,
  insideNow: 5,
  waitingNow: 2,
  overstayNow: 1,
  parcelsAtGate: 3,
  keysOut: 0,
  openSos: 0,
  roundsDueNext2h: 0,
  onDutyGuards: 2,
};

const SCREENS: [string, () => ReactNode, string][] = [
  ['Gate Home', () => <GateHome />, 'gate-tile-newVisitor'],
  ['Settings', () => <SettingsScreen />, 'gate-settings'],
  ['Emergency Contacts', () => <EmergencyContactsScreen />, 'gate-emergency-contacts'],
  ['Sync Status', () => <SyncStatusScreen />, 'gate-home-link'],
  ['Failure Queue', () => <FailureQueueScreen />, 'gate-home-link'],
];

afterEach(() => resetHomeSummary());

describe('every console control has an accessible name (BR-27-63)', () => {
  it.each(SCREENS)('%s', async (_name, ui, ready) => {
    mockApi({ 'GET /gate/summary': ok(summary), 'GET /gate/sync/batches': ok([]) });
    renderGate(ui());
    await screen.findByTestId(ready);
    await waitFor(() => undefined);
    const controls = document.querySelectorAll<HTMLElement>(
      'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="switch"], [role="tab"]',
    );
    expect(controls.length).toBeGreaterThan(0);
    const unnamed = [...controls]
      .filter(el => {
        try {
          expect(el).toHaveAccessibleName(); // jest-dom: any non-empty accessible name
          return false;
        } catch {
          return true;
        }
      })
      .map(el => el.outerHTML.slice(0, 120));
    expect(unnamed).toEqual([]);
    // live regions: the sync status in the strip and every banner
    expect(screen.getByTestId('gate-sync-dot')).toHaveAttribute('aria-live', 'polite');
    document
      .querySelectorAll('[data-banner]')
      .forEach(b => expect(['status', 'alert']).toContain(b.getAttribute('role')));
  });
});

// ------------------------------------------------------------------ contrast of the themes

type Vars = Record<string, string>;
function themeVars(): Record<'day' | 'hc' | 'night', Vars> {
  const css = readFileSync(join(process.cwd(), 'src/app/(gate)/gate.css'), 'utf8');
  const block = (selector: string): Vars => {
    const start = css.indexOf(`${selector} {`);
    const body = css.slice(start, css.indexOf('}', start));
    const out: Vars = {};
    for (const m of body.matchAll(/--(g-[a-z0-9-]+):\s*(#[0-9a-f]{6})/gi)) out[m[1]] = m[2];
    return out;
  };
  const day = block('.gate-root');
  return {
    day,
    hc: { ...day, ...block(".gate-root[data-gate-theme='hc']") },
    night: { ...day, ...block(".gate-root[data-gate-theme='night']") },
  };
}
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5]
    .map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe('theme contrast (BR-27-56, BR-27-63)', () => {
  const PAIRS: [string, string][] = [
    ['g-fg', 'g-bg'],
    ['g-fg', 'g-surface'],
    ['g-fg', 'g-surface-2'],
    ['g-muted', 'g-bg'],
    ['g-muted', 'g-surface'],
    ['g-muted', 'g-surface-2'],
    ['g-accent-fg', 'g-accent'],
    ['g-ok', 'g-ok-bg'],
    ['g-warn', 'g-warn-bg'],
    ['g-bad', 'g-bad-bg'],
    ['g-info', 'g-info-bg'],
    ['g-bad', 'g-bg'],
  ];
  it.each([
    ['day', 4.5],
    ['night', 4.5],
    ['hc', 7],
  ] as const)('%s theme: every text pair at least %s:1', (theme, min) => {
    const v = themeVars()[theme];
    const low = PAIRS.map(([fg, bg]) => [fg, bg, contrast(v[fg], v[bg])] as const).filter(
      ([, , r]) => r < min,
    );
    expect(low).toEqual([]);
    // white text on the solid SOS red
    expect(contrast('#ffffff', v['g-bad-solid'])).toBeGreaterThanOrEqual(min);
  });
});
