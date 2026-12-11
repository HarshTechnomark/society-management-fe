'use client';
import Link from 'next/link';
import { useT } from '@/lib/i18n';
import { useOnline } from '@/lib/resident/online';
import { residentHref } from '@/lib/resident/routes';
import type { AppBanner } from '@/types/resident';
import { AccountActions } from '../shell/AccountActions';

/** Offline banner under the header (11.13, key `offline.banner`). */
export function OfflineBanner() {
  const { t } = useT();
  const online = useOnline();
  if (online) return null;
  return (
    <div role="status" className="bg-[#3b4750] px-4 py-2 text-center text-[13.5px] font-semibold text-white">
      {t('offline.banner')}
    </div>
  );
}

/** Suspended society (BR-25-30): reads, paying dues and SOS keep working. */
export function SocietyBanner({ banner }: { banner: AppBanner | null }) {
  const { t } = useT();
  if (!banner || banner.kind !== 'SUSPENDED') return null;
  return (
    <div
      role="status"
      className="bg-[#fbe7c6] px-4 py-2 text-center text-[13.5px] font-semibold text-[#6f4200]"
    >
      {t('banner.suspended')}
    </div>
  );
}

/**
 * Closed society (BR-25-30, US-25-9): only this page, with "In an emergency call 112", the personal data export,
 * the society switcher (header) and logout.
 */
export function ClosurePage({ emergency = '112' }: { emergency?: string }) {
  const { t } = useT();
  return (
    <section className="glass mx-auto my-6 flex max-w-[560px] flex-col gap-3 p-6 text-center">
      <h1 className="text-[22px] font-bold tracking-tight">{t('closure.title')}</h1>
      <p className="text-[14.5px] text-muted">{t('closure.text')}</p>
      <a
        href={`tel:${emergency}`}
        className="mx-auto inline-flex min-h-[48px] items-center rounded-full bg-bad px-6 text-[16px] font-bold text-white"
      >
        {t('help.call112')}
      </a>
      <Link href={residentHref('/profile/privacy')} className="text-[14px] font-semibold underline">
        {t('closure.export')}
      </Link>
      <div className="mx-auto">
        <AccountActions />
      </div>
    </section>
  );
}
