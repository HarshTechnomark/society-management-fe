import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, resetAll, sampleMe } from '@/test/helpers';
import { appConfigRaw, shellRoutes } from '@/test/residentFixtures';
import { setMe } from '@/lib/auth';
import { mapAppConfig } from '@/services/residentMappers';
import { COMMUNITY_STANDARD, RESIDENT_KEYS, setPlan, signIn } from '@/test/communityFixtures';
import { COMMUNITY_TILES, CommunityGrid, visibleTiles } from './CommunityGrid';

vi.mock('next/navigation', () => navigationMock());

const features = (over: Record<string, boolean> = {}) => ({ ...appConfigRaw().features, ...over });

beforeEach(() => {
  resetAll();
  const me = sampleMe({ permissions: ['resident.home.view'] });
  me.session.clientApp = 'RESIDENT';
  setMe(me);
});

describe('Community grid (spec 11.9)', () => {
  it('draws one tile per feature that is on, linking to the moved screens', async () => {
    mockApi(
      shellRoutes(appConfigRaw({ features: features({ notices: true, meetings: true, ruleBook: true }) })),
    );
    render(<CommunityGrid />);
    const grid = await screen.findByRole('list');
    const links = within(grid).getAllByRole('link');
    expect(links.map(l => l.getAttribute('href'))).toEqual([
      '/resident/community/notices',
      '/resident/community/polls',
      '/resident/community/meetings',
      '/resident/community/amenities',
      '/resident/community/bookings',
      '/resident/community/documents',
      '/resident/community/certificates',
      '/resident/community/rules',
      '/resident/community/directory',
      '/resident/community/committee',
      '/resident/community/finances',
    ]);
    // elections is off in the fixture
    expect(screen.queryByTestId('community-tile-elections')).toBeNull();
  });

  it('shows the module 26 tiles from app-config features and resident.community.view, first and in spec order', () => {
    const all = { communityFeed: true, events: true, marketplace: true, groups: true, lostFound: true };
    const config = mapAppConfig(appConfigRaw({ features: features({ notices: true, ...all }) }));
    const me = signIn(RESIDENT_KEYS);
    expect(
      visibleTiles(config, me)
        .map(t => t.key)
        .slice(0, 6),
    ).toEqual(['feed', 'events', 'marketplace', 'groups', 'lostFound', 'notices']);
    expect(COMMUNITY_TILES.find(t => t.key === 'lostFound')?.path).toBe('/community/lost-found');
    // only the areas the API turned on (plan key or read mode, decided by the BE)
    const some = mapAppConfig(appConfigRaw({ features: features({ communityFeed: true, events: true }) }));
    expect(visibleTiles(some, me).map(t => t.key)).toEqual(expect.arrayContaining(['feed', 'events']));
    expect(visibleTiles(some, me).map(t => t.key)).not.toContain('groups');
  });

  it('hides the module 26 tiles on Starter (features off) and without the permission', async () => {
    const on = appConfigRaw({
      features: features({
        events: true,
        communityFeed: true,
        marketplace: true,
        groups: true,
        lostFound: true,
      }),
    });
    const config = mapAppConfig(on);
    // Starter: the API turns the features off
    const starter = mapAppConfig(appConfigRaw({ features: features({ notices: true }) }));
    const keys = visibleTiles(starter, signIn(RESIDENT_KEYS)).map(t => t.key);
    for (const k of ['events', 'feed', 'marketplace', 'groups', 'lostFound']) expect(keys).not.toContain(k);
    setPlan(COMMUNITY_STANDARD);
    const noKey = signIn(['resident.home.view']);
    expect(visibleTiles(config, noKey).map(t => t.key)).not.toContain('feed');
    expect(visibleTiles(config, null).map(t => t.key)).not.toContain('feed');
    // the grid itself
    signIn(RESIDENT_KEYS);
    mockApi(shellRoutes(on));
    render(<CommunityGrid />);
    expect(await screen.findByTestId('community-tile-feed')).toHaveAttribute(
      'href',
      '/resident/community/feed',
    );
    expect(screen.getByTestId('community-tile-lostFound')).toHaveTextContent('Lost and found');
  });

  it('finances follow app-config finance.visible and committee follows settings.committeeVisible', () => {
    const config = mapAppConfig(
      appConfigRaw({
        finance: { visible: false, level: null },
        settings: { ...appConfigRaw().settings, committeeVisible: false },
      }),
    );
    const keys = visibleTiles(config).map(t => t.key);
    expect(keys).not.toContain('finances');
    expect(keys).not.toContain('committee');
  });

  it('a limited member (family) sees only what the API turned on for them', async () => {
    mockApi(
      shellRoutes(
        appConfigRaw({
          units: [{ unitId: 51, label: 'B-1204', relation: 'FAMILY' }],
          features: {
            ...Object.fromEntries(Object.keys(appConfigRaw().features).map(k => [k, false])),
            notices: true,
            committee: true,
          },
          finance: { visible: false, level: null },
        }),
      ),
    );
    render(<CommunityGrid />);
    await screen.findByTestId('community-tile-notices');
    expect(screen.getAllByRole('link')).toHaveLength(2);
  });

  it('shows the empty state when nothing is on, and nothing for a closed society', () => {
    const none = mapAppConfig(appConfigRaw({ features: {}, finance: { visible: false, level: null } }));
    expect(visibleTiles(none)).toEqual([]);
    const closed = mapAppConfig(appConfigRaw({ society: { ...appConfigRaw().society, status: 'CLOSED' } }));
    expect(visibleTiles(closed)).toEqual([]);
  });

  it('renders a page error with Retry when app-config fails', async () => {
    mockApi({ ...shellRoutes(), 'GET /me/app-config': err(500, 'INTERNAL_ERROR') });
    render(<CommunityGrid />);
    expect(await screen.findByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});
