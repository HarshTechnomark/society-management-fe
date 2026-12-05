import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { STAFF_ADMIN, STAFF_PREMIUM, STAFF_STANDARD, pageOf, reviewRaw } from '@/test/staffFixtures';
import { ReviewsTab, reviewActions } from './ReviewsTab';

vi.mock('next/navigation', () => navigationMock());
beforeEach(() => resetAll());

type Routes = Parameters<typeof mockApi>[0];
const starsOnly = reviewRaw({
  linkId: 9102,
  helpName: 'Meena Kale',
  unitLabel: 'B-0402',
  reviewText: null,
  ratingStars: 5,
});

function show(extra: Routes = {}, perms = STAFF_ADMIN, features = STAFF_PREMIUM) {
  signInAs(perms, features);
  const api = mockApi({
    'GET /domestic-help/reviews': ok([reviewRaw(), starsOnly], 'OK', pageOf(2)),
    ...extra,
  });
  render(
    <ToastProvider>
      <ReviewsTab />
    </ToastProvider>,
  );
  return api;
}
const reviewUrls = (api: ReturnType<typeof mockApi>) =>
  api.fn.mock.calls
    .map(c => new URL(String(c[0])))
    .filter(u => u.pathname.endsWith('/domestic-help/reviews'));

describe('reviewActions (6.8)', () => {
  it('publishes from PENDING or HIDDEN and hides from PENDING or PUBLISHED', () => {
    expect(reviewActions('PENDING')).toEqual({ publish: true, hide: true });
    expect(reviewActions('PUBLISHED')).toEqual({ publish: false, hide: true });
    expect(reviewActions('HIDDEN')).toEqual({ publish: true, hide: false });
  });
});

describe('Reviews tab (11.1, 8.14)', () => {
  it('shows the pending queue first with stars, text, help and flat', async () => {
    const api = show();
    const list = await screen.findByRole('list', { name: 'Reviews' });
    const first = within(list).getByRole('listitem', { name: 'Review of Sunita Pawar' });
    expect(within(first).getByRole('img', { name: '4 of 5 stars' })).toBeInTheDocument();
    expect(first).toHaveTextContent('Punctual');
    expect(first).toHaveTextContent('Sunita Pawar · A-1203');
    expect(within(list).getByRole('listitem', { name: 'Review of Meena Kale' })).toHaveTextContent(
      'Stars only',
    );
    expect(reviewUrls(api)[0]!.searchParams.get('reviewStatus')).toBe('PENDING');
    expect(screen.getByRole('button', { name: 'Pending' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('switches to Hidden and shows the moderation note with Publish only', async () => {
    const api = show();
    await screen.findByRole('list', { name: 'Reviews' });
    api.fn.mockClear();
    mockApi({
      'GET /domestic-help/reviews': ok(
        [reviewRaw({ reviewStatus: 'HIDDEN', reviewModerationNote: 'Personal remarks' })],
        'OK',
        pageOf(1),
      ),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Hidden' }));
    expect(await screen.findByText('Note: Personal remarks')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publish review of Sunita Pawar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hide review of Sunita Pawar' })).not.toBeInTheDocument();
  });

  it('publishes with the version', async () => {
    const api = show({
      'POST /domestic-help/reviews/9101/publish': ok(reviewRaw({ reviewStatus: 'PUBLISHED', version: 4 })),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Publish review of Sunita Pawar' }));
    await waitFor(() =>
      expect(api.last('POST', '/domestic-help/reviews/9101/publish')?.body).toEqual({ version: 3 }),
    );
    expect(await screen.findByText('Review published.')).toBeInTheDocument();
  });

  it('hides with a note of 5 to 200 characters', async () => {
    const api = show({
      'POST /domestic-help/reviews/9101/hide': ok(reviewRaw({ reviewStatus: 'HIDDEN', version: 4 })),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Hide review of Sunita Pawar' }));
    const dlg = await screen.findByRole('dialog', { name: 'Hide review of Sunita Pawar' });
    await userEvent.type(within(dlg).getByLabelText(/Reason/), 'abc');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Hide' }));
    expect(api.last('POST', '/domestic-help/reviews/9101/hide')).toBeUndefined();
    await userEvent.type(within(dlg).getByLabelText(/Reason/), ' rude words');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Hide' }));
    await waitFor(() =>
      expect(api.last('POST', '/domestic-help/reviews/9101/hide')?.body).toEqual({
        note: 'abc rude words',
        version: 3,
      }),
    );
  });

  it('says INVALID_STATE in words and reloads on STALE_VERSION', async () => {
    const api = show({
      'POST /domestic-help/reviews/9101/publish': [err(409, 'STALE_VERSION'), err(409, 'INVALID_STATE')],
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Publish review of Sunita Pawar' }));
    expect(await screen.findByText('Someone else changed this. Refresh and try again.')).toBeInTheDocument();
    await waitFor(() => expect(reviewUrls(api).length).toBeGreaterThanOrEqual(2));
    await userEvent.click(await screen.findByRole('button', { name: 'Publish review of Sunita Pawar' }));
    expect(
      await screen.findByText('This is not allowed in the current state. Refresh and try again.'),
    ).toBeInTheDocument();
  });

  it('shows no moderation buttons without staff.domestic_help.approve', async () => {
    show({}, ['staff.domestic_help.view']);
    await screen.findByRole('list', { name: 'Reviews' });
    expect(screen.queryByRole('button', { name: /Publish review/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Hide review/ })).not.toBeInTheDocument();
  });

  it('shows the empty queue', async () => {
    show({ 'GET /domestic-help/reviews': ok([], 'OK', pageOf(0)) });
    expect(await screen.findByText('Nothing to moderate')).toBeInTheDocument();
  });

  it('shows the upgrade card when the plan lacks reviews', async () => {
    show({ 'GET /domestic-help/reviews': err(402, 'FEATURE_NOT_IN_PLAN') }, STAFF_ADMIN, STAFF_STANDARD);
    expect(await screen.findByText('Not available in your plan')).toBeInTheDocument();
  });
});
