import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, ok, resetAll, router } from '@/test/helpers';
import {
  COMMUNITY_STANDARD,
  RESIDENT_KEYS,
  configRaw,
  lostFoundRaw,
  pageOf,
  setPlan,
  signIn,
} from '@/test/communityFixtures';
import { daysBefore, societyToday } from '../../shared/ActionKit';
import {
  LostFoundDetailScreen,
  LostFoundNewScreen,
  LostFoundScreen,
  flattenLocations,
} from './LostFoundScreens';

vi.mock('next/navigation', async () => (await import('@/test/helpers')).navigationMock());

beforeEach(() => {
  resetAll();
  signIn(RESIDENT_KEYS);
  setPlan(COMMUNITY_STANDARD);
});

const queries = (api: ReturnType<typeof mockApi>, path: string) =>
  api.fn.mock.calls
    .map(c => new URL(String(c[0])))
    .filter(u => u.pathname === `/api/v1${path}`)
    .map(u => Object.fromEntries(u.searchParams));

const me = { displayName: 'Meera K.', unitLabel: 'A-1203', isMe: true, former: false };
const other = { displayName: 'Ravi P.', unitLabel: 'C-201', isMe: false, former: false };
/** My LOST item with a claim from Ravi. */
const myItem = (over: Record<string, unknown> = {}) =>
  lostFoundRaw({
    kind: 'LOST',
    title: 'House keys',
    reporter: me,
    verificationNote: 'Blue tag',
    heldAtDesk: false,
    ...over,
  });

describe('helpers', () => {
  it('flattens the location tree with path labels; society dates', () => {
    const tree = [
      {
        id: 1,
        nodeType: 'BUILDING',
        name: 'A Wing',
        children: [{ id: 2, nodeType: 'FLOOR', name: 'Floor 3', children: [] }],
      },
      { id: 3, nodeType: 'AREA', name: 'Clubhouse', pathLabel: 'Clubhouse', children: [] },
    ];
    expect(flattenLocations(tree as never)).toEqual([
      { id: 1, label: 'A Wing' },
      { id: 2, label: 'A Wing › Floor 3' },
      { id: 3, label: 'Clubhouse' },
    ]);
    expect(societyToday(Date.parse('2026-12-14T20:00:00Z'))).toBe('2026-12-15'); // IST is ahead
    expect(daysBefore('2026-03-01', 60)).toBe('2025-12-31');
  });
});

describe('LostFoundScreen (spec 11.6)', () => {
  it('cards show kind, category, place, date, desk and status; filters change the query', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/lost-found': ok(pageOf([lostFoundRaw(), myItem({ id: 641, status: 'CLAIM_PENDING' })])),
    });
    render(<LostFoundScreen />);
    const cards = await screen.findAllByTestId('lostfound-card');
    expect(cards[0]).toHaveTextContent('Found');
    expect(cards[0]).toHaveTextContent('Keys');
    expect(cards[0]).toHaveTextContent('Clubhouse, Near the gate');
    expect(cards[0]).toHaveTextContent('12 Dec 2026');
    expect(cards[0]).toHaveTextContent('At the security desk');
    expect(cards[0]).toHaveTextContent('Open');
    expect(cards[0]).toHaveTextContent(/Expires in \d+ days/);
    expect(cards[1]).toHaveTextContent('Claim pending');
    expect(screen.getByRole('link', { name: 'Report an item' })).toHaveAttribute(
      'href',
      '/resident/community/lost-found/new',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Found' }));
    fireEvent.click(screen.getByLabelText('Only items at the security desk'));
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'RETURNED' } });
    await waitFor(() =>
      expect(queries(api, '/community/lost-found').at(-1)).toEqual({
        kind: 'FOUND',
        status: 'RETURNED',
        heldAtDesk: 'true',
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Lost' }));
    // the desk filter is for found items only
    expect(screen.queryByLabelText('Only items at the security desk')).toBeNull();
    await waitFor(() =>
      expect(queries(api, '/community/lost-found').at(-1)).toEqual({ kind: 'LOST', status: 'RETURNED' }),
    );
  });

  it('empty "Mine" tab', async () => {
    mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/lost-found': ok(pageOf([])),
    });
    render(<LostFoundScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Mine' }));
    expect(await screen.findByText('You have not reported or claimed anything.')).toBeInTheDocument();
  });
});

describe('LostFoundDetailScreen: claim flow (US-26-12, BR-26-56)', () => {
  it('a neighbour claims a FOUND item ("This is mine", 5 to 500 characters)', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/lost-found/640': ok(lostFoundRaw()),
      'POST /community/lost-found/640/claim': ok(
        lostFoundRaw({
          status: 'CLAIM_PENDING',
          counterparty: me,
          claimMessage: 'Blue tag, three keys',
          version: 2,
        }),
      ),
    });
    render(<LostFoundDetailScreen itemId={640} />);
    const detail = await screen.findByTestId('lostfound-detail');
    expect(detail).toHaveTextContent('This item is at the security desk.');
    expect(detail).toHaveTextContent('Suresh P., D-104');
    expect(screen.queryByTestId('verification-note')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'This is mine' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Message/), { target: { value: 'Mine' } });
    expect(within(dialog).getByRole('button', { name: 'Send' })).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText(/Message/), { target: { value: 'Blue tag, three keys' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send' }));
    await waitFor(() =>
      expect(api.last('POST', '/community/lost-found/640/claim')?.body).toEqual({
        message: 'Blue tag, three keys',
      }),
    );
    const card = await screen.findByTestId('claim-card');
    expect(card).toHaveTextContent('Your claim');
    expect(card).toHaveTextContent('Waiting for the reporter to accept.');
    expect(within(card).getByRole('button', { name: 'Withdraw' })).toBeInTheDocument();
  });

  it('"I found this" on a LOST item; LOSTFOUND_CLAIM_PENDING shown', async () => {
    mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/lost-found/640': ok(lostFoundRaw({ kind: 'LOST' })),
      'POST /community/lost-found/640/claim': err(409, 'LOSTFOUND_CLAIM_PENDING'),
    });
    render(<LostFoundDetailScreen itemId={640} />);
    fireEvent.click(await screen.findByRole('button', { name: 'I found this' }));
    fireEvent.change(screen.getByLabelText(/Message/), { target: { value: 'Found it near the lift' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Someone has already claimed this item.')).toBeInTheDocument();
  });

  it('reporter: private detail, claim card with Accept, then Mark as returned with { version }', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/lost-found/640': ok(
        myItem({ status: 'CLAIM_PENDING', counterparty: other, claimMessage: 'Found near lift', version: 2 }),
      ),
      'POST /community/lost-found/640/claim/accept': ok(
        myItem({
          status: 'CLAIM_ACCEPTED',
          counterparty: other,
          claimMessage: 'Found near lift',
          version: 3,
        }),
      ),
      'POST /community/lost-found/640/returned': ok(
        myItem({ status: 'RETURNED', counterparty: other, version: 4 }),
      ),
    });
    render(<LostFoundDetailScreen itemId={640} />);
    expect(await screen.findByTestId('verification-note')).toHaveTextContent('Blue tag');
    const card = screen.getByTestId('claim-card');
    expect(card).toHaveTextContent('Ravi P., C-201');
    expect(card).toHaveTextContent('Found near lift');
    expect(screen.queryByRole('button', { name: 'I found this' })).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: 'Accept' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Accept' }));
    await waitFor(() =>
      expect(api.last('POST', '/community/lost-found/640/claim/accept')?.body).toEqual({ version: 2 }),
    );
    const accepted = await screen.findByText(/Claim accepted. Meet to hand the item over/);
    expect(accepted).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByTestId('claim-card')).getByRole('button', { name: 'Mark as returned' }),
    );
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Mark as returned' }),
    );
    await waitFor(() =>
      expect(api.last('POST', '/community/lost-found/640/returned')?.body).toEqual({ version: 3 }),
    );
    expect(await screen.findByText('This item is back with its owner.')).toBeInTheDocument();
  });

  it('reporter rejects with a note; reopen after accept uses withdraw', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/lost-found/640': ok(
        myItem({ status: 'CLAIM_PENDING', counterparty: other, version: 2 }),
      ),
      'GET /community/lost-found/641': ok(
        myItem({ id: 641, status: 'CLAIM_ACCEPTED', counterparty: other, version: 5 }),
      ),
      'POST /community/lost-found/640/claim/reject': ok(myItem({ version: 3 })),
      'POST /community/lost-found/641/claim/withdraw': ok(myItem({ id: 641, version: 6 })),
    });
    const { unmount } = render(<LostFoundDetailScreen itemId={640} />);
    fireEvent.click(within(await screen.findByTestId('claim-card')).getByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Note/), { target: { value: 'Not the same keys' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject' }));
    await waitFor(() =>
      expect(api.last('POST', '/community/lost-found/640/claim/reject')?.body).toEqual({
        version: 2,
        note: 'Not the same keys',
      }),
    );
    await waitFor(() => expect(screen.queryByTestId('claim-card')).toBeNull());
    unmount();
    render(<LostFoundDetailScreen itemId={641} />);
    fireEvent.click(within(await screen.findByTestId('claim-card')).getByRole('button', { name: 'Reopen' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Reopen' }));
    await waitFor(() =>
      expect(api.last('POST', '/community/lost-found/641/claim/withdraw')?.body).toEqual({ version: 5 }),
    );
  });

  it('reporter closes an OPEN item and can delete it; expired item shows the expiry date', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/lost-found/640': ok(myItem({ version: 4 })),
      'POST /community/lost-found/640/close': ok(myItem({ status: 'CLOSED', version: 5 })),
      'DELETE /community/lost-found/640': { status: 204 },
      'GET /community/lost-found/642': ok(
        lostFoundRaw({ id: 642, status: 'EXPIRED', expiresAt: '2026-12-01T00:00:00.000Z' }),
      ),
    });
    const { unmount } = render(<LostFoundDetailScreen itemId={640} />);
    const actions = await screen.findByTestId('lostfound-actions');
    expect(within(actions).queryByRole('button', { name: 'Report' })).toBeNull(); // own item
    fireEvent.click(within(actions).getByRole('button', { name: 'Close' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Close' }));
    await waitFor(() =>
      expect(api.last('POST', '/community/lost-found/640/close')?.body).toEqual({ version: 4 }),
    );
    await waitFor(() => expect(screen.getByTestId('lostfound-detail')).toHaveTextContent('Closed'));
    fireEvent.click(within(screen.getByTestId('lostfound-actions')).getByRole('button', { name: 'Delete' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/resident/community/lost-found'));
    unmount();
    render(<LostFoundDetailScreen itemId={642} />);
    expect(await screen.findByText('Expired on 1 Dec 2026')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'This is mine' })).toBeNull();
  });

  it('a neighbour can report the item; no claim button while posting is blocked', async () => {
    mockApi({
      'GET /community/config': ok(configRaw({ canWrite: false, writeBlockedReason: 'NO_UNIT' })),
      'GET /community/lost-found/640': ok(lostFoundRaw()),
    });
    render(<LostFoundDetailScreen itemId={640} />);
    const actions = await screen.findByTestId('lostfound-actions');
    expect(within(actions).getByRole('button', { name: 'Report' })).toBeInTheDocument();
    await screen.findByTestId('community-write-blocked');
    expect(screen.queryByRole('button', { name: 'This is mine' })).toBeNull();
  });
});

describe('LostFoundNewScreen', () => {
  const locations = ok([
    { id: 12, nodeType: 'AREA', name: 'Clubhouse', pathLabel: 'Clubhouse', children: [] },
  ]);

  it('validates title, date and place; FOUND sends heldAtDesk and the location node', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /locations': locations,
      'POST /community/lost-found': ok(lostFoundRaw({ id: 700 })),
    });
    render(<LostFoundNewScreen />);
    const form = await screen.findByTestId('lostfound-form');
    expect(screen.queryByRole('switch', { name: 'It is at the security desk' })).toBeNull(); // LOST
    fireEvent.click(within(form).getByRole('button', { name: 'Report item' }));
    expect(await screen.findByText('3 to 100 characters.')).toBeInTheDocument();
    expect(screen.getByText('Pick a place or describe it.')).toBeInTheDocument();
    const date = screen.getByLabelText(/Lost on/);
    fireEvent.change(date, { target: { value: daysBefore(societyToday(), 61) } });
    fireEvent.click(within(form).getByRole('button', { name: 'Report item' }));
    expect(await screen.findByText('Pick a date from the last 60 days.')).toBeInTheDocument();

    fireEvent.click(within(form).getByRole('button', { name: 'I found something' }));
    fireEvent.change(screen.getByLabelText(/Found on/), { target: { value: societyToday() } });
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: 'Bunch of keys' } });
    fireEvent.change(await screen.findByLabelText('Place in the society'), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText(/Private detail/), { target: { value: 'Blue tag' } });
    fireEvent.click(screen.getByRole('switch', { name: 'It is at the security desk' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Report item' }));
    await waitFor(() =>
      expect(api.last('POST', '/community/lost-found')?.body).toEqual({
        kind: 'FOUND',
        category: 'KEYS',
        title: 'Bunch of keys',
        happenedOn: societyToday(),
        verificationNote: 'Blue tag',
        locationNodeId: 12,
        heldAtDesk: true,
      }),
    );
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/resident/community/lost-found/700'));
  });

  it('free-text place without the tree; a society-word hit is HIDDEN and explained', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /locations': err(403, 'PERMISSION_DENIED'),
      'POST /community/lost-found': ok(lostFoundRaw({ id: 701, status: 'HIDDEN' })),
    });
    render(<LostFoundNewScreen />);
    await screen.findByTestId('lostfound-form');
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: 'Black wallet' } });
    fireEvent.change(screen.getByLabelText(/Category/), { target: { value: 'WALLET' } });
    fireEvent.change(screen.getByLabelText(/Where exactly/), { target: { value: 'Near the gym' } });
    await waitFor(() => expect(screen.queryByLabelText('Place in the society')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Report item' }));
    await waitFor(() =>
      expect(api.last('POST', '/community/lost-found')?.body).toMatchObject({
        kind: 'LOST',
        category: 'WALLET',
        locationText: 'Near the gym',
      }),
    );
    expect(await screen.findByTestId('lostfound-held')).toHaveTextContent(
      'The committee is checking this item',
    );
  });

  it('API errors are shown (posting ban with the end date)', async () => {
    mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /locations': locations,
      'POST /community/lost-found': err(403, 'COMMUNITY_POSTING_RESTRICTED', [
        { field: 'endsAt', message: 'ban', endsAt: '2026-12-30T12:30:00.000Z' },
      ]),
    });
    render(<LostFoundNewScreen />);
    await screen.findByTestId('lostfound-form');
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: 'Black wallet' } });
    fireEvent.change(screen.getByLabelText(/Where exactly/), { target: { value: 'Near the gym' } });
    fireEvent.click(screen.getByRole('button', { name: 'Report item' }));
    expect(await screen.findByText(/You cannot post until 30 Dec/)).toBeInTheDocument();
  });
});
