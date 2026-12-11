import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setMe } from '@/lib/auth';
import { err, mockApi, navigationMock, ok, resetAll, router, sampleMe, search } from '@/test/helpers';
import { searchRaw, shellRoutes } from '@/test/residentFixtures';
import { SEARCH_DEBOUNCE_MS, SearchScreen } from './SearchScreen';

vi.mock('next/navigation', () => navigationMock());

function signIn() {
  const me = sampleMe({ permissions: ['resident.home.view'] });
  me.session.clientApp = 'RESIDENT';
  setMe(me);
}

const searchUrls = (fn: { mock: { calls: unknown[][] } }) =>
  fn.mock.calls.map(c => new URL(String(c[0]))).filter(u => u.pathname.endsWith('/me/search'));

beforeEach(() => {
  resetAll();
  signIn();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('search (spec 8.7, 11.5)', () => {
  it('searches the ?q= of the URL and groups results by type in the 8.7 order, opened by deep link', async () => {
    search.current = new URLSearchParams('q=lift');
    const api = mockApi({ ...shellRoutes(), 'GET /me/search': ok(searchRaw()) });
    render(<SearchScreen />);
    expect(screen.getByRole('searchbox')).toHaveValue('lift');
    const groups = await screen.findAllByRole('region');
    expect(groups.map(g => within(g).getByRole('heading').textContent)).toEqual([
      'Notices',
      'Complaints and issues',
      'Documents',
    ]);
    expect(screen.getByRole('link', { name: /Lift maintenance schedule/ })).toHaveAttribute(
      'href',
      '/resident/community/notices/290',
    );
    expect(screen.getByRole('link', { name: /Lift 2, Tower B stopped/ })).toHaveAttribute(
      'href',
      '/resident/help/issues/508',
    );
    expect(screen.getByRole('link', { name: /Lift AMC 2026/ })).toHaveAttribute(
      'href',
      '/resident/community/documents?doc=44',
    );
    expect(screen.getByText('Not searched: Amenities')).toBeInTheDocument();
    const [url] = searchUrls(api.fn);
    expect(url.searchParams.get('q')).toBe('lift');
    expect(url.searchParams.get('unitId')).toBe('51');
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('waits 300 ms after typing and sends one request, then keeps the query in the URL', async () => {
    const api = mockApi({ ...shellRoutes(), 'GET /me/search': ok(searchRaw()) });
    render(<SearchScreen />);
    await userEvent.type(screen.getByRole('searchbox'), 'lift');
    expect(searchUrls(api.fn)).toHaveLength(0);
    await screen.findByRole('link', { name: /Lift maintenance schedule/ });
    expect(searchUrls(api.fn)).toHaveLength(1);
    expect(SEARCH_DEBOUNCE_MS).toBe(300);
    expect(router.replace).toHaveBeenCalledWith('/resident/search?q=lift');
  });

  it('Clear also drops ?q= from the address', async () => {
    mockApi({ ...shellRoutes(), 'GET /me/search': ok(searchRaw()) });
    render(<SearchScreen />);
    await userEvent.type(screen.getByRole('searchbox'), 'lift');
    await screen.findByRole('link', { name: /Lift maintenance schedule/ });
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(router.replace).toHaveBeenLastCalledWith('/resident/search');
  });

  it('asks for 2 letters and does not search 1', async () => {
    const api = mockApi({ ...shellRoutes(), 'GET /me/search': ok(searchRaw()) });
    render(<SearchScreen />);
    await userEvent.type(screen.getByRole('searchbox'), 'l');
    expect(screen.getByText('Type at least 2 letters')).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toHaveAttribute('aria-invalid', 'true');
    await new Promise(r => setTimeout(r, SEARCH_DEBOUNCE_MS + 100));
    expect(searchUrls(api.fn)).toHaveLength(0);
  });

  it('says "Nothing found" for no results', async () => {
    search.current = new URLSearchParams('q=xyz');
    mockApi({ ...shellRoutes(), 'GET /me/search': ok({ q: 'xyz', results: [], skipped: [] }) });
    render(<SearchScreen />);
    expect(await screen.findByTestId('search-empty')).toHaveTextContent('Nothing found for ‘xyz’');
  });

  it('shows "Too many tries" on 429 without Retry', async () => {
    search.current = new URLSearchParams('q=lift');
    mockApi({ ...shellRoutes(), 'GET /me/search': err(429, 'RATE_LIMITED') });
    render(<SearchScreen />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Too many tries. Please wait a minute.');
    expect(within(alert).queryByRole('button')).toBeNull();
  });

  it('shows the error with Retry and searches again', async () => {
    search.current = new URLSearchParams('q=lift');
    const api = mockApi({
      ...shellRoutes(),
      'GET /me/search': [err(500, 'INTERNAL_ERROR'), ok(searchRaw())],
    });
    render(<SearchScreen />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong. Try again.');
    await userEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('link', { name: /Lift maintenance schedule/ })).toBeInTheDocument();
    expect(searchUrls(api.fn)).toHaveLength(2);
  });

  it('is disabled offline with "Needs internet" and sends nothing', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    search.current = new URLSearchParams('q=lift');
    const api = mockApi({ ...shellRoutes(), 'GET /me/search': ok(searchRaw()) });
    render(<SearchScreen />);
    expect(screen.getByRole('searchbox')).toBeDisabled();
    expect(screen.getByText('Needs internet')).toBeInTheDocument();
    await new Promise(r => setTimeout(r, SEARCH_DEBOUNCE_MS + 100));
    await waitFor(() => expect(searchUrls(api.fn)).toHaveLength(0));
  });
});
