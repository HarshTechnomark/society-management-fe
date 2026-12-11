'use client';
import Link from 'next/link';
import { Empty } from '../states/States';
import { useT, type MessageKey } from '@/lib/i18n';
import { residentHref } from '@/lib/resident/routes';

export type CommunityArea = 'events' | 'feed' | 'marketplace' | 'groups';

/**
 * Events, feed, marketplace and groups belong to module 26, which is not built: their Community tiles are hidden
 * (spec 11.9) and an old or typed address lands here instead of a 404.
 */
export function NotInThisEdition({ area }: { area: CommunityArea }) {
  const { t } = useT();
  const name = t(`community.area.${area}` as MessageKey);
  return (
    <Empty
      title={t('community.unavailable.title')}
      text={t('community.unavailable.text', { area: name })}
      action={
        <Link href={residentHref('/community')} className="font-semibold underline">
          {t('tab.community')}
        </Link>
      }
    />
  );
}
