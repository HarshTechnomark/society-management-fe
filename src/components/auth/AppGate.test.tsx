import { render, screen, waitFor } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll, router, sampleMe } from '@/test/helpers';
import { getMe, setMe } from '@/lib/auth';
import { api, configureApiClient, markSignedIn } from '@/lib/apiClient';
import { AppGate } from './AppGate';

vi.mock('next/navigation', () => navigationMock());

beforeEach(() => {
  resetAll();
  vi.stubEnv('NEXT_PUBLIC_CLIENT_APP', '');
});
afterEach(() => vi.unstubAllEnvs());

const sessionOf = (clientApp: 'PLATFORM' | 'ADMIN' | 'RESIDENT') => {
  const me = sampleMe();
  me.session.clientApp = clientApp;
  return me;
};
const page = (app: 'PLATFORM' | 'ADMIN' | 'RESIDENT') => (
  <AppGate app={app}>
    <p>inside</p>
  </AppGate>
);

describe('AppGate on the single sign-in address', () => {
  it('shows the app to a person signed in to it', async () => {
    setMe(sessionOf('ADMIN'));
    mockApi({ 'GET /auth/me': ok(sessionOf('ADMIN')) });
    render(page('ADMIN'));
    expect(await screen.findByText('inside')).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('sends a person signed in to another app to their own home, and shows nothing of this one', async () => {
    setMe(sessionOf('RESIDENT'));
    mockApi({ 'GET /auth/me': ok(sessionOf('RESIDENT')) });
    render(page('ADMIN'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/resident'));
    expect(screen.queryByText('inside')).toBeNull();
  });

  it('sends a platform session away from a society area, and a society session away from the platform', async () => {
    setMe(sessionOf('PLATFORM'));
    mockApi({ 'GET /auth/me': ok(sessionOf('PLATFORM')) });
    const { unmount } = render(page('ADMIN'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/platform'));
    unmount();
    router.replace.mockReset();
    setMe(sessionOf('ADMIN'));
    render(page('PLATFORM'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/admin'));
  });

  it('sends a person whose session ended to the sign-in page saying so, remembering where they wanted to go', async () => {
    markSignedIn(true);
    mockApi({ 'GET /auth/me': err(401, 'UNAUTHENTICATED') });
    render(page('ADMIN'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/login?r=expired&next=%2F'));
    expect(screen.queryByText('inside')).toBeNull();
  });

  it('sends a first-time visitor of a deep link to a plain sign-in page (no "session expired"), keeping next', async () => {
    window.history.replaceState(null, '', '/admin/billing?tab=dues');
    mockApi({ 'GET /auth/me': err(401, 'UNAUTHENTICATED') });
    render(page('ADMIN'));
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/login?next=%2Fadmin%2Fbilling%3Ftab%3Ddues'),
    );
  });

  it('remembers a sign-in until the person signs out', () => {
    setMe(sessionOf('ADMIN'));
    expect(localStorage.getItem('sa_signed_in')).toBe('1');
  });

  it('renders nothing of the page before hydration, so a page of the wrong app never calls the API', () => {
    const api = mockApi({});
    expect(renderToString(page('PLATFORM'))).not.toContain('inside');
    expect(api.fn).not.toHaveBeenCalled();
  });

  it('shows nothing until the session is known', async () => {
    mockApi({ 'GET /auth/me': ok(sessionOf('ADMIN')) });
    render(page('ADMIN'));
    expect(screen.queryByText('inside')).toBeNull();
    expect(await screen.findByText('inside')).toBeInTheDocument();
  });
});

describe('AppGate on a role address', () => {
  beforeEach(() => vi.stubEnv('NEXT_PUBLIC_CLIENT_APP', 'RESIDENT'));
  afterEach(() => Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true }));

  it('renders at once and stays for a signed-in person', async () => {
    setMe(sessionOf('RESIDENT'));
    mockApi({});
    render(page('RESIDENT'));
    expect(await screen.findByText('inside')).toBeInTheDocument();
    await new Promise(r => setTimeout(r, 10));
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('sends a signed-out visitor (401) to the sign-in page with next (bug B: no endless Loading)', async () => {
    window.history.replaceState(null, '', '/pay/invoices');
    mockApi({ 'GET /auth/me': err(401, 'UNAUTHENTICATED') });
    render(page('RESIDENT'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/login?next=%2Fpay%2Finvoices'));
  });

  it('sends a signed-out QR sticker scan to sign-in and back to the sticker (re-check J)', async () => {
    window.history.replaceState(null, '', '/q/rzWeD7U1pt0t');
    mockApi({ 'GET /auth/me': err(401, 'UNAUTHENTICATED') });
    render(page('RESIDENT'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/login?next=%2Fq%2FrzWeD7U1pt0t'));
  });

  it('one redirect only: a later 401 of the shell does not wrap the sign-in address (re-check H)', async () => {
    window.history.replaceState(null, '', '/today');
    const redirect = vi.fn();
    configureApiClient({ redirect });
    mockApi({
      'GET /auth/me': err(401, 'UNAUTHENTICATED'),
      'GET /platform-announcements': err(401, 'UNAUTHENTICATED'),
      'POST /auth/refresh': err(401, 'UNAUTHENTICATED'),
    });
    render(page('ADMIN'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/login?next=%2Ftoday'));
    await expect(api('/platform-announcements')).rejects.toMatchObject({ status: 401 });
    expect(redirect).not.toHaveBeenCalled();
  });

  it('offline start: uses the last-known session (no token) instead of an endless skeleton', async () => {
    const me = sessionOf('RESIDENT');
    me.user.name = 'Sai Reddy';
    setMe(me); // stores the summary
    const saved = localStorage.getItem('sa_session_summary')!;
    expect(saved).not.toMatch(/mobile|email|token/i);
    resetAll();
    localStorage.setItem('sa_session_summary', saved);
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    render(page('RESIDENT'));
    await waitFor(() => expect(getMe()?.offline).toBe(true));
    expect(getMe()).toMatchObject({ activeSocietyId: 1, user: { id: 101, name: 'Sai Reddy', mobile: null } });
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('offline with no last-known session: the offline page', async () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign, pathname: '/resident', search: '' });
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
    mockApi({});
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    render(page('RESIDENT'));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/offline.html'));
    vi.unstubAllGlobals();
  });

  it('signing out clears the last-known session', () => {
    setMe(sessionOf('RESIDENT'));
    expect(localStorage.getItem('sa_session_summary')).not.toBeNull();
    setMe(null);
    expect(localStorage.getItem('sa_session_summary')).toBeNull();
  });
});
