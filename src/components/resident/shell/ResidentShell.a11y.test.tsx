/**
 * Accessibility of the resident shell (spec 25 section 11.16): landmarks, skip link, tab bar `nav` with `aria-current`,
 * accessible names of every icon button, 44 px targets, live regions, focus after navigation, reduced motion.
 * Role and label queries only (axe-core and Lighthouse are not available in vitest).
 */
import { act, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, navigationMock, resetAll, sampleMe } from '@/test/helpers';
import { shellRoutes } from '@/test/residentFixtures';
import { ToastProvider } from '@/components/ui/Toast';
import { setMe } from '@/lib/auth';
import { announce } from '../a11y/Announcer';
import { ResidentShell } from './ResidentShell';
import { Page } from '@/components/common/PageHead';

const nav = vi.hoisted(() => ({ path: '/resident' }));
vi.mock('next/navigation', () => ({ ...navigationMock(), usePathname: () => nav.path }));

function media(desktop: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((q: string) => ({
      matches: desktop && q.includes('1001'),
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
}
const shell = () =>
  render(
    <ToastProvider>
      <ResidentShell>
        <h1>Screen</h1>
        <button type="button">Inside</button>
      </ResidentShell>
    </ToastProvider>,
  );

beforeEach(() => {
  resetAll();
  nav.path = '/resident';
  media(false);
  const me = sampleMe({ permissions: ['resident.home.view'] });
  me.session.clientApp = 'RESIDENT';
  setMe(me);
  mockApi(shellRoutes());
});
afterEach(() => vi.unstubAllGlobals());

describe('resident shell accessibility (11.16)', () => {
  it('has banner, main and navigation landmarks and a skip link to the main content', async () => {
    shell();
    await screen.findByTestId('resident-tabbar');
    expect(screen.getByRole('banner')).toBeInTheDocument();
    const main = screen.getByRole('main');
    expect(main).toHaveAttribute('id', 'resident-main');
    expect(main).toHaveAttribute('tabindex', '-1');
    const skip = screen.getByRole('link', { name: 'Skip to main content' });
    expect(skip).toHaveAttribute('href', '#resident-main');
    expect(skip.className).toContain('min-h-[44px]');
    expect(screen.getByRole('navigation', { name: 'Main sections' })).toBeInTheDocument();
  });

  it('marks the current tab with aria-current and keeps every tab at least 44 px', async () => {
    nav.path = '/resident/help/sos';
    shell();
    const bar = await screen.findByRole('navigation', { name: 'Main sections' });
    const links = within(bar).getAllByRole('link');
    expect(links.filter(l => l.getAttribute('aria-current') === 'page').map(l => l.textContent)).toEqual([
      'Help',
    ]);
    for (const l of links) expect(l.className).toMatch(/min-h-\[48px\]/);
    // tab labels scale with the text size setting (rem, not px)
    for (const l of links) expect(l.className).toContain('text-[0.6875rem]');
  });

  it('gives every icon button a name and hides decorative icons', async () => {
    shell();
    await screen.findByTestId('resident-tabbar');
    const banner = screen.getByRole('banner');
    expect(within(banner).getByRole('link', { name: 'Search' })).toBeInTheDocument();
    expect(await within(banner).findByRole('link', { name: /Notifications, 3 unread/ })).toBeInTheDocument();
    expect(within(banner).getByRole('button', { name: /SOS/ })).toBeInTheDocument();
    for (const el of [...within(banner).getAllByRole('link'), ...within(banner).getAllByRole('button')])
      expect(el).toHaveAccessibleName();
    for (const svg of document.querySelectorAll('header svg, nav svg'))
      expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByTestId('bell-badge')).toHaveAttribute('aria-hidden', 'true');
  });

  it('turns off the header transition under prefers-reduced-motion', async () => {
    shell();
    await screen.findByTestId('resident-tabbar');
    expect(screen.getByRole('banner').className).toContain('motion-reduce:transition-none');
  });

  it('announces through one polite and one assertive live region', async () => {
    shell();
    await screen.findByTestId('resident-tabbar');
    act(() => announce('Visitor at the gate: Ramesh Kumar', 'assertive'));
    expect(screen.getByTestId('announce-assertive')).toHaveAttribute('aria-live', 'assertive');
    expect(screen.getByTestId('announce-assertive')).toHaveTextContent('Visitor at the gate: Ramesh Kumar');
    act(() => announce('Saved'));
    expect(screen.getByTestId('announce-polite')).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByTestId('announce-polite')).toHaveTextContent('Saved');
  });

  it('a wrapped module screen (common Page) does not add a second main landmark', async () => {
    render(
      <ToastProvider>
        <ResidentShell>
          <Page>
            <h1>Notices</h1>
          </Page>
        </ResidentShell>
      </ToastProvider>,
    );
    await screen.findByTestId('resident-tabbar');
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByRole('main')).toHaveAttribute('id', 'resident-main');
  });

  it('moves focus to the main content after navigation, not on first load', async () => {
    const view = shell();
    const tab = within(await screen.findByTestId('resident-tabbar')).getByRole('link', { name: 'Pay' });
    expect(screen.getByRole('main')).not.toHaveFocus();
    tab.focus();
    nav.path = '/resident/pay';
    view.rerender(
      <ToastProvider>
        <ResidentShell>
          <h1>Pay</h1>
        </ResidentShell>
      </ToastProvider>,
    );
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('desktop: the same items in a sidebar navigation with aria-current', async () => {
    media(true);
    nav.path = '/resident/community/notices';
    shell();
    const side = await screen.findByTestId('resident-sidebar');
    const current = within(side)
      .getAllByRole('link')
      .filter(l => l.getAttribute('aria-current') === 'page');
    expect(current.map(l => l.textContent)).toEqual(['Community']);
    for (const l of within(within(side).getByRole('navigation')).getAllByRole('link'))
      expect(l.className).toContain('min-h-[44px]');
  });
});
