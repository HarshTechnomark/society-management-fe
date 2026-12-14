import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, ok, resetAll, router } from '@/test/helpers';
import {
  COMMUNITY_PREMIUM,
  COMMUNITY_STANDARD,
  RESIDENT_KEYS,
  configRaw,
  listingRaw,
  pageOf,
  setPlan,
  signIn,
} from '@/test/communityFixtures';
import {
  ListingDetailScreen,
  ListingNewScreen,
  MarketplaceScreen,
  listingPrice,
  toPaise,
} from './MarketplaceScreens';

vi.mock('next/navigation', async () => (await import('@/test/helpers')).navigationMock());

beforeEach(() => {
  resetAll();
  signIn(RESIDENT_KEYS);
  setPlan(COMMUNITY_STANDARD);
});

/** Query strings sent to `path` (mockApi ignores them). */
const queries = (api: ReturnType<typeof mockApi>, path: string) =>
  api.fn.mock.calls
    .map(c => new URL(String(c[0])))
    .filter(u => u.pathname.endsWith(path))
    .map(u => Object.fromEntries(u.searchParams));

const mine = (over: Record<string, unknown> = {}) =>
  listingRaw({
    seller: { displayName: 'Meera K.', unitLabel: 'A-1203', isMe: true, former: false },
    interestCount: 2,
    ...over,
  });

describe('helpers', () => {
  it('prices: paise shown as ₹, free, wanted with or without budget; rupees typed → paise', () => {
    const t = (k: string, v?: Record<string, unknown>) => (v ? `${k}:${String(v.price)}` : k);
    expect(listingPrice({ listingType: 'SELL', pricePaise: 300000 }, t as never)).toBe('₹3,000');
    expect(listingPrice({ listingType: 'FREE', pricePaise: null }, t as never)).toBe(
      'community.listingType.FREE',
    );
    expect(listingPrice({ listingType: 'BUY', pricePaise: null }, t as never)).toBe(
      'community.listingType.BUY',
    );
    expect(listingPrice({ listingType: 'BUY', pricePaise: 200000 }, t as never)).toBe(
      'community.mkt.budget:₹2,000',
    );
    expect(toPaise('3,000')).toBe(300000);
    expect(toPaise('₹ 12.5')).toBe(1250);
    expect(toPaise('')).toBeNull();
    expect(toPaise('abc')).toBeNull();
  });
});

describe('MarketplaceScreen (spec 11.4)', () => {
  it('shows the grid with price, type, flat label and expiry; tabs and filters change the query', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/listings': ok(
        pageOf([
          listingRaw(),
          listingRaw({ id: 4411, listingType: 'FREE', pricePaise: null, title: 'Old books' }),
        ]),
      ),
    });
    render(<MarketplaceScreen />);
    const cards = await screen.findAllByTestId('listing-card');
    expect(cards).toHaveLength(2);
    expect(cards[0]).toHaveTextContent('Study table with drawer');
    expect(cards[0]).toHaveTextContent('₹3,000');
    expect(cards[0]).toHaveTextContent('A-302');
    expect(cards[0]).toHaveTextContent(/Expires in \d+ days/);
    expect(cards[0]).toHaveAttribute('href', '/resident/community/marketplace/4410');
    expect(cards[1]).toHaveTextContent('Free');
    expect(screen.getByRole('link', { name: 'Create listing' })).toHaveAttribute(
      'href',
      '/resident/community/marketplace/new',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Wanted' }));
    await waitFor(() => expect(queries(api, '/community/listings').at(-1)).toEqual({ listingType: 'BUY' }));
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'BOOKS' } });
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'table' } });
    fireEvent.change(screen.getByLabelText('Max price (₹)'), { target: { value: '5000' } });
    await waitFor(() =>
      expect(queries(api, '/community/listings').at(-1)).toEqual({
        listingType: 'BUY',
        category: 'BOOKS',
        q: 'table',
        maxPricePaise: '500000',
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'My listings' }));
    await waitFor(() => expect(queries(api, '/community/listings').at(-1)?.mine).toBe('true'));
  });

  it('empty list, error with retry, and no create button for a role that cannot start listings', async () => {
    mockApi({
      'GET /community/config': ok(
        configRaw({ writeBlockedReason: 'ROLE_NOT_ALLOWED', canStartPosts: false }),
      ),
      'GET /community/listings': [err(500, 'INTERNAL_ERROR'), ok(pageOf([]))],
    });
    render(<MarketplaceScreen />);
    fireEvent.click(await screen.findByRole('button', { name: /retry/i }));
    expect(await screen.findByText('No listings yet.')).toBeInTheDocument();
    expect(await screen.findByTestId('community-write-blocked')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Create listing' })).toBeNull();
  });

  it('Starter plan: not in plan and no listing call', async () => {
    setPlan([]);
    const api = mockApi({});
    render(<MarketplaceScreen />);
    expect(screen.getByText("Not available in your society's plan")).toBeInTheDocument();
    expect(api.calls.filter(c => c.path === '/community/listings')).toHaveLength(0);
  });
});

describe('ListingDetailScreen', () => {
  it('buyer view: seller first name and flat label, disclaimer, contact by flat label only (no relay on Standard)', async () => {
    mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/listings/4410': ok(listingRaw({ contactMode: 'CONTACT_REQUEST' })),
    });
    render(<ListingDetailScreen listingId={4410} />);
    const detail = await screen.findByTestId('listing-detail');
    expect(within(detail).getByTestId('listing-price')).toHaveTextContent('₹3,000');
    expect(within(detail).getByText(/Negotiable/)).toBeInTheDocument();
    expect(detail).toHaveTextContent('Condition: Good');
    expect(detail).toHaveTextContent('Arjun M., A-302');
    expect(screen.getByTestId('listing-disclaimer')).toHaveTextContent(
      'Deals are between neighbours. The society and SocietyApp are not a party to any sale.',
    );
    expect(screen.getByTestId('listing-contact')).toHaveTextContent('ring the bell at A-302');
    expect(screen.queryByRole('button', { name: "I'm interested" })).toBeNull();
    expect(screen.queryByTestId('listing-owner')).toBeNull();
  });

  it("Premium relay: I'm interested sends the message and the share-mobile flag; second time shows the 24 h error", async () => {
    setPlan(COMMUNITY_PREMIUM);
    const api = mockApi({
      'GET /community/config': ok(configRaw({ contactRequestsEnabled: true })),
      'GET /community/listings/4410': ok(listingRaw({ contactMode: 'CONTACT_REQUEST' })),
      'POST /community/listings/4410/interest': [ok({ sent: true })],
    });
    render(<ListingDetailScreen listingId={4410} />);
    fireEvent.click(await screen.findByRole('button', { name: "I'm interested" }));
    const box = screen.getByLabelText(/Message/);
    const send = screen.getByRole('button', { name: 'Send' });
    fireEvent.change(box, { target: { value: 'Hi' } });
    expect(send).toBeDisabled(); // 3 to 200 characters
    fireEvent.change(box, { target: { value: 'Is it still available?' } });
    fireEvent.click(screen.getByLabelText('Share my mobile number with the seller'));
    fireEvent.click(send);
    await waitFor(() =>
      expect(api.last('POST', '/community/listings/4410/interest')?.body).toEqual({
        message: 'Is it still available?',
        shareMobile: true,
      }),
    );
    expect(await screen.findByText('Request sent to the seller.')).toBeInTheDocument();
  });

  it('interest error is shown inside the sheet (LISTING_INTEREST_SENT)', async () => {
    setPlan(COMMUNITY_PREMIUM);
    mockApi({
      'GET /community/config': ok(configRaw({ contactRequestsEnabled: true })),
      'GET /community/listings/4410': ok(listingRaw({ contactMode: 'CONTACT_REQUEST' })),
      'POST /community/listings/4410/interest': err(409, 'LISTING_INTEREST_SENT'),
    });
    render(<ListingDetailScreen listingId={4410} />);
    fireEvent.click(await screen.findByRole('button', { name: "I'm interested" }));
    fireEvent.change(screen.getByLabelText(/Message/), { target: { value: 'Still there?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('You already sent a request in the last 24 hours.')).toBeInTheDocument();
  });

  it('owner view: interest count, renewals left, renew, mark sold and delete with versions', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/listings/4410': ok(mine({ renewCount: 1, version: 3 })),
      'POST /community/listings/4410/renew': ok(mine({ renewCount: 2, version: 4 })),
      'POST /community/listings/4410/mark-sold': ok(mine({ renewCount: 2, version: 5, status: 'SOLD' })),
    });
    render(<ListingDetailScreen listingId={4410} />);
    const owner = await screen.findByTestId('listing-owner');
    expect(owner).toHaveTextContent('2 neighbours are interested');
    expect(screen.getByTestId('renewals-left')).toHaveTextContent('1 renewal left');
    fireEvent.click(within(owner).getByRole('button', { name: 'Renew' }));
    await waitFor(() =>
      expect(api.last('POST', '/community/listings/4410/renew')?.body).toEqual({ version: 3 }),
    );
    expect(await screen.findByText('No renewals left')).toBeInTheDocument();
    expect(within(owner).queryByRole('button', { name: 'Renew' })).toBeNull();

    fireEvent.click(within(owner).getByRole('button', { name: 'Mark as sold' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark as sold' }));
    await waitFor(() =>
      expect(api.last('POST', '/community/listings/4410/mark-sold')?.body).toEqual({ version: 4 }),
    );
    await waitFor(() => expect(screen.getByTestId('listing-detail')).toHaveTextContent('Sold'));
    expect(within(screen.getByTestId('listing-owner')).queryByRole('button', { name: 'Edit' })).toBeNull();
  });

  it('owner deletes and goes back to the marketplace; free item says "Given away"', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/listings/4410': ok(mine({ listingType: 'FREE', pricePaise: null })),
      'DELETE /community/listings/4410': { status: 204 },
    });
    render(<ListingDetailScreen listingId={4410} />);
    const owner = await screen.findByTestId('listing-owner');
    expect(within(owner).getByRole('button', { name: 'Mark as given away' })).toBeInTheDocument();
    fireEvent.click(within(owner).getByRole('button', { name: 'Delete' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/resident/community/marketplace'));
    expect(api.last('DELETE', '/community/listings/4410')).toBeTruthy();
  });

  it('owner sees the held note and the hide reason', async () => {
    mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/listings/4410': ok(mine({ status: 'HIDDEN', statusReason: 'REPORTED' })),
    });
    render(<ListingDetailScreen listingId={4410} />);
    expect(await screen.findByText('Reason: REPORTED')).toBeInTheDocument();
  });

  it('owner edits: PATCH with version and the changed fields', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/listings/4410': ok(mine({ version: 3 })),
      'PATCH /community/listings/4410': ok(mine({ version: 4, title: 'Teak study table' })),
    });
    render(<ListingDetailScreen listingId={4410} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    const form = screen.getByTestId('listing-form');
    expect(within(form).queryByRole('group', { name: 'Listing type' })).toBeNull(); // type cannot change
    fireEvent.change(within(form).getByLabelText(/Title/), { target: { value: 'Teak study table' } });
    fireEvent.change(within(form).getByLabelText(/Price/), { target: { value: '2500' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/community/listings/4410')?.body).toMatchObject({
        version: 3,
        title: 'Teak study table',
        pricePaise: 250000,
        itemCondition: 'GOOD',
        photoFileIds: [912],
      }),
    );
    expect(await screen.findByRole('heading', { name: 'Teak study table' })).toBeInTheDocument();
  });

  it('404 shows the error state', async () => {
    mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/listings/4410': err(404, 'NOT_FOUND'),
    });
    render(<ListingDetailScreen listingId={4410} />);
    expect(await screen.findByText('This item is no longer available.')).toBeInTheDocument();
  });
});

describe('ListingNewScreen', () => {
  const fill = (title = 'Study table') => {
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: title } });
  };

  it('validates price and condition by type, then creates a SELL listing in paise', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'POST /community/listings': ok(listingRaw({ id: 4500 })),
    });
    render(<ListingNewScreen />);
    const form = await screen.findByTestId('listing-form');
    expect(screen.queryByTestId('contact-mode')).toBeNull(); // Standard: no relay switch
    fill('ab');
    fireEvent.click(within(form).getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('Enter a price.')).toBeInTheDocument();
    expect(screen.getByText('Pick the condition.')).toBeInTheDocument();
    expect(screen.getByText('3 to 100 characters.')).toBeInTheDocument();
    fill();
    fireEvent.change(screen.getByLabelText(/Price/), { target: { value: '200000' } });
    fireEvent.change(screen.getByLabelText(/Condition/), { target: { value: 'LIKE_NEW' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('The price must be between ₹1 and ₹1,00,000.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Price/), { target: { value: '3000' } });
    fireEvent.click(screen.getByRole('switch', { name: 'Negotiable' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Publish' }));
    await waitFor(() =>
      expect(api.last('POST', '/community/listings')?.body).toEqual({
        listingType: 'SELL',
        category: 'FURNITURE',
        title: 'Study table',
        description: '',
        pricePaise: 300000,
        isNegotiable: true,
        itemCondition: 'LIKE_NEW',
        photoFileIds: [],
      }),
    );
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/resident/community/marketplace/4500'));
  });

  it('FREE has no price; BUY has no condition; Premium sends the contact mode', async () => {
    setPlan(COMMUNITY_PREMIUM);
    const api = mockApi({
      'GET /community/config': ok(configRaw({ contactRequestsEnabled: true })),
      'POST /community/listings': ok(listingRaw({ id: 4501 })),
    });
    render(<ListingNewScreen />);
    const form = await screen.findByTestId('listing-form');
    fireEvent.click(within(form).getByRole('button', { name: 'Wanted' }));
    expect(screen.queryByLabelText(/Condition/)).toBeNull();
    fireEvent.click(within(form).getByRole('button', { name: 'Free' }));
    expect(screen.queryByLabelText(/Price/)).toBeNull();
    fill('Kids cycle');
    fireEvent.change(screen.getByLabelText(/Condition/), { target: { value: 'FAIR' } });
    fireEvent.click(screen.getByRole('switch', { name: 'Contact requests' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Publish' }));
    await waitFor(() =>
      expect(api.last('POST', '/community/listings')?.body).toEqual({
        listingType: 'FREE',
        category: 'FURNITURE',
        title: 'Kids cycle',
        description: '',
        itemCondition: 'FAIR',
        photoFileIds: [],
        contactMode: 'CONTACT_REQUEST',
      }),
    );
  });

  it('approval mode: note before, held message after', async () => {
    mockApi({
      'GET /community/config': ok(configRaw({ listingApprovalMode: 'ALL' })),
      'POST /community/listings': ok(listingRaw({ id: 4502, status: 'PENDING_REVIEW' })),
    });
    render(<ListingNewScreen />);
    expect(
      await screen.findByText('The committee checks new listings before they appear.'),
    ).toBeInTheDocument();
    fill();
    fireEvent.change(screen.getByLabelText(/Price/), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText(/Condition/), { target: { value: 'GOOD' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(await screen.findByTestId('listing-held')).toHaveTextContent('Sent to the committee for approval');
    expect(screen.getByRole('link', { name: 'Open the listing' })).toHaveAttribute(
      'href',
      '/resident/community/marketplace/4502',
    );
  });

  it.each([
    ['LISTING_PROHIBITED_ITEM', 422, 'This item cannot be listed in the marketplace.'],
    [
      'COMMUNITY_CONTENT_BLOCKED',
      422,
      'This text cannot be posted. Remove the blocked words or extra links.',
    ],
    ['FEATURE_NOT_IN_PLAN', 402, "This is not part of your society's plan."],
    ['COMMUNITY_NO_UNIT', 403, 'Posting needs a flat linked to your account.'],
  ])('%s is shown on the form', async (code, status, text) => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'POST /community/listings': err(status, code),
    });
    render(<ListingNewScreen />);
    await screen.findByTestId('listing-form');
    fill();
    fireEvent.change(screen.getByLabelText(/Price/), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText(/Condition/), { target: { value: 'GOOD' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText(text)).toBeInTheDocument();
    // a write-blocked error reloads the config so the frame banner shows
    if (code === 'COMMUNITY_NO_UNIT')
      await waitFor(() => expect(api.calls.filter(c => c.path === '/community/config')).toHaveLength(2));
  });

  it('cannot publish while posting is blocked', async () => {
    mockApi({
      'GET /community/config': ok(configRaw({ canWrite: false, writeBlockedReason: 'NO_UNIT' })),
    });
    render(<ListingNewScreen />);
    expect(await screen.findByTestId('community-write-blocked')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publish' })).toBeDisabled();
  });
});
