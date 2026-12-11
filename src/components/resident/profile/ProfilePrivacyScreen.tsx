'use client';
import { DeleteAccountCard, PendingDeletionBanner } from '@/components/auth/security/DeleteAccountCard';
import { PrivacyScreen } from '@/components/residents/app/PrivacyScreen';
import { Alert } from '@/components/ui/Alert';
import { loadMe, useMe } from '@/lib/auth';
import { useT } from '@/lib/i18n';
import { useAppConfig } from '@/lib/resident/appConfig';
import { DataExportCard } from './DataExportCard';

/**
 * Profile › Privacy (spec 25 section 11.10): the module 09 directory switches, then Download my data and Delete my
 * account (module 02 deletion request with step-up, 30-day grace, Cancel). A limited member (family or caretaker link
 * in `app-config.units`) sees "Ask the primary member for more access" (11.11). On a closed society only the export,
 * deletion and the closure path stay (BR-25-30), so the society-guarded directory switches are not loaded.
 */
export function ProfilePrivacyScreen() {
  const { t } = useT();
  const { me } = useMe();
  const { config } = useAppConfig();
  const closed = config?.society?.status === 'CLOSED';
  const limited = (config?.units ?? []).some(u => u.relation === 'FAMILY' || u.relation === 'CARETAKER');
  const scheduled = me?.user.deletionScheduledFor ?? null;
  const refresh = () => void loadMe(true);
  return (
    <>
      {config?.society && !closed && <PrivacyScreen />}
      <div
        className="mx-auto grid w-full max-w-[1100px] gap-4 px-4 pb-8 sm:px-6"
        data-testid="privacy-extras"
      >
        {(closed || !config?.society) && (
          <h1 className="pt-5 text-[26px] font-bold tracking-tight max-[700px]:text-[22px]">
            {t('profile.privacy.title')}
          </h1>
        )}
        {limited && <Alert tone="info">{t('profile.privacy.limited')}</Alert>}
        <DataExportCard />
        <section className="grid gap-2" aria-label={t('profile.privacy.deleteTitle')}>
          {scheduled && <PendingDeletionBanner date={scheduled} onCancelled={refresh} />}
          <p className="px-1 text-[13.5px] text-muted">{t('profile.privacy.deleteConsequences')}</p>
          <DeleteAccountCard scheduledFor={scheduled} onChanged={refresh} />
        </section>
      </div>
    </>
  );
}
