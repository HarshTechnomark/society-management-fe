'use client';
import Link from 'next/link';
import { Empty, PageError, Skeleton } from '@/components/resident/states/States';
import { useT, type MessageKey } from '@/lib/i18n';
import { useAppConfig } from '@/lib/resident/appConfig';
import { residentHref } from '@/lib/resident/routes';
import type { AppConfig, AppFeature } from '@/types/resident';
import { Main } from '@/components/common/Main';

export interface CommunityTile {
  key: string;
  path: string;
  /** `app-config.features` key that shows the tile (permission and plan, decided by the API). */
  feature: AppFeature;
  /** Monogram in the round badge (decorative). */
  icon: string;
}

/**
 * Tiles of spec 11.9 in its order. Surveys has no list screen yet (a survey opens from its notification or notice at
 * `/community/surveys/<id>`), so it has no tile: the old tile opened the plain notices list. Module 26 (Events, Feed, Marketplace, Groups) is not built: those tiles are listed
 * as hidden (`MODULE_26`) and never shown, whatever the config says ("hidden tiles until then").
 */
export const COMMUNITY_TILES: CommunityTile[] = [
  { key: 'notices', path: '/community/notices', feature: 'notices', icon: 'N' },
  { key: 'polls', path: '/community/polls', feature: 'polls', icon: 'P' },
  { key: 'elections', path: '/community/elections', feature: 'elections', icon: 'E' },
  { key: 'meetings', path: '/community/meetings', feature: 'meetings', icon: 'M' },
  { key: 'amenities', path: '/community/amenities', feature: 'amenities', icon: 'A' },
  { key: 'bookings', path: '/community/bookings', feature: 'amenities', icon: 'B' },
  { key: 'documents', path: '/community/documents', feature: 'documents', icon: 'D' },
  { key: 'certificates', path: '/community/certificates', feature: 'certificates', icon: 'C' },
  { key: 'rules', path: '/community/rules', feature: 'ruleBook', icon: 'R' },
  { key: 'directory', path: '/community/directory', feature: 'directory', icon: 'Di' },
  { key: 'committee', path: '/community/committee', feature: 'committee', icon: 'Co' },
  { key: 'finances', path: '/community/finances', feature: 'finances', icon: '₹' },
];
export const MODULE_26: AppFeature[] = ['events', 'communityFeed', 'marketplace', 'groups'];

/** The tiles `config` shows (BR-25-12: from features only, never role names; module 26 always hidden). */
export function visibleTiles(config: AppConfig | null): CommunityTile[] {
  if (!config || config.society?.status === 'CLOSED') return [];
  return COMMUNITY_TILES.filter(tile => {
    if (MODULE_26.includes(tile.feature) || !config.features[tile.feature]) return false;
    if (tile.key === 'finances') return config.finance.visible;
    if (tile.key === 'committee') return config.settings.committeeVisible;
    return true;
  });
}

/** Community tab entry (spec 25 section 11.9): a grid of glass tiles. Not per flat. */
export function CommunityGrid() {
  const { t } = useT();
  const { config, error, reload } = useAppConfig();
  const tiles = visibleTiles(config);
  return (
    <Main className="mx-auto w-full max-w-[960px] px-4 py-5 sm:px-6 sm:py-8" data-testid="community-grid">
      <h1 className="text-[26px] font-bold tracking-tight max-[700px]:text-[22px]">{t('tab.community')}</h1>
      <p className="mt-1 text-[14px] text-muted">{t('community.lead')}</p>
      <div className="mt-5">
        {!config && error != null ? (
          <PageError error={error} onRetry={reload} />
        ) : !config ? (
          <Skeleton lines={4} card />
        ) : tiles.length === 0 ? (
          <Empty title={t('community.empty.title')} text={t('community.empty.text')} />
        ) : (
          <ul className="grid grid-cols-2 gap-3 min-[600px]:grid-cols-3 min-[1001px]:grid-cols-4">
            {tiles.map(tile => (
              <li key={tile.key}>
                <Link
                  href={residentHref(tile.path)}
                  data-testid={`community-tile-${tile.key}`}
                  className="glass flex h-full min-h-[112px] flex-col gap-2 p-4 hover:bg-white/80 focus-visible:outline-2"
                >
                  <span
                    aria-hidden="true"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-navy text-[14px] font-bold text-[#FDF8EE]"
                  >
                    {tile.icon}
                  </span>
                  <span className="text-[15px] font-bold">
                    {t(`community.tile.${tile.key}` as MessageKey)}
                  </span>
                  <span className="text-[12.5px] text-muted">
                    {t(`community.tile.${tile.key}.sub` as MessageKey)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Main>
  );
}
