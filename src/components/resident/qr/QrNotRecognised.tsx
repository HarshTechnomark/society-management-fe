'use client';
import Link from 'next/link';
import { Empty } from '../states/States';
import { useT } from '@/lib/i18n';
import { RESIDENT_PREFIX } from '@/lib/resident/routes';

/** `/q/[code]` with a code that is neither a building issue QR nor a parking sticker (spec 11.14). */
export function QrNotRecognised() {
  const { t } = useT();
  return (
    <Empty
      title={t('deepLink.qrUnknown')}
      text={t('deepLink.qrUnknownText')}
      action={
        <Link href={RESIDENT_PREFIX} className="font-semibold underline">
          {t('states.goHome')}
        </Link>
      }
    />
  );
}
