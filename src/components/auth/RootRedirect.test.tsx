import { render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll, router, sampleMe } from '@/test/helpers';
import { setMe } from '@/lib/auth';
import { RootRedirect } from './RootRedirect';

vi.mock('next/navigation', () => navigationMock());

beforeEach(resetAll);

describe('RootRedirect (`/` of a role host, re-check K)', () => {
  it('sends a first visit to the sign-in page without calling the API', async () => {
    const api = mockApi({});
    render(<RootRedirect />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/login'));
    expect(api.fn).not.toHaveBeenCalled();
  });

  it('sends a signed-in person to their app home', async () => {
    const me = sampleMe();
    me.session.clientApp = 'GATE';
    setMe(me);
    render(<RootRedirect />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/gate'));
  });

  // a summary left behind (another tab, a reload): the server decides
  const summary = () =>
    localStorage.setItem(
      'sa_session_summary',
      JSON.stringify({
        user: { id: 1, name: 'A', locale: 'en-IN' },
        clientApp: 'WORK',
        memberships: [],
        activeSocietyId: null,
        permissions: [],
        features: [],
      }),
    );

  it('sends an expired session (401) to the sign-in page', async () => {
    summary();
    mockApi({ 'GET /auth/me': err(401, 'UNAUTHENTICATED') });
    render(<RootRedirect />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/login'));
  });

  it('a summary and a live session: the app home of that session', async () => {
    summary();
    const me = sampleMe();
    me.session.clientApp = 'ADMIN';
    mockApi({ 'GET /auth/me': ok(me) });
    render(<RootRedirect />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/admin'));
  });
});
