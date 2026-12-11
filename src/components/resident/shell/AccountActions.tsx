'use client';
import { SwitchAppButton } from '@/components/auth/SwitchAppButton';
import { Button } from '@/components/ui/Button';
import { markSigningOut } from '@/lib/apiClient';
import { signOut } from '@/lib/auth';
import { useT } from '@/lib/i18n';
import { resetPreferences } from '@/lib/resident/preferences';
import { resetResidentScope } from '@/lib/resident/units';

/**
 * "Open <other app>" (single sign-in address) and Sign out. Desktop: sidebar footer; phone: the Profile tab (part c
 * keeps it on `/profile` and `/profile/about`). Sign out clears the module 25 client state and caches (BR-25-28).
 */
export function AccountActions() {
  const { t } = useT();
  return (
    <div className="flex flex-wrap gap-2">
      <SwitchAppButton />
      <Button
        variant="glass"
        size="sm"
        onClick={() => {
          // from now on a 401 of a poll in flight must not win with "your session expired" (re-check bug F)
          markSigningOut(true);
          void resetResidentScope().finally(() => {
            resetPreferences();
            void signOut();
          });
        }}
      >
        {t('shell.signOut')}
      </Button>
    </div>
  );
}
