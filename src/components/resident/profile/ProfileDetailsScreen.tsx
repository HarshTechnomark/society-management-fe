'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ContactCard } from '@/components/auth/security/ContactCard';
import { NeedsInternet, PageError, Skeleton } from '@/components/resident/states/States';
import { errorText } from '@/components/resident/states/errorKey';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { ApiError } from '@/lib/apiClient';
import { loadMe } from '@/lib/auth';
import { LOCALE_NAMES, useT } from '@/lib/i18n';
import { useOnline } from '@/lib/resident/online';
import { residentHref } from '@/lib/resident/routes';
import { authService } from '@/services/auth.service';
import type { Me } from '@/types/auth';
import { ProfilePage } from './ProfileList';

/**
 * Personal details (spec 25 section 11.10): name (`PATCH /auth/me` with `version`), mobile change with OTP and email
 * change (module 02 contact card, step-up handled by the API client), language shortcut. Read only offline.
 */
export function ProfileDetailsScreen() {
  const { t } = useT();
  const me = useLoad(() => authService.me(), 'me');
  const security = useLoad(() => authService.security(), 'security');
  return (
    <ProfilePage title={t('profile.details.title')} backLabel={t('tab.profile')} testId="profile-details">
      {me.loading && !me.data ? (
        <Skeleton lines={4} card />
      ) : !me.data ? (
        <PageError error={me.error} onRetry={me.reload} />
      ) : (
        <NameForm
          key={me.data.user.version}
          user={me.data.user}
          onSaved={() => {
            me.reload();
            void loadMe(true);
          }}
        />
      )}
      <div className="mt-4">
        {security.data ? (
          <ContactCard data={security.data} onChanged={security.reload} />
        ) : security.error != null ? (
          <PageError error={security.error} onRetry={security.reload} />
        ) : (
          <Skeleton lines={2} card />
        )}
      </div>
    </ProfilePage>
  );
}

function NameForm({ user, onSaved }: { user: Me['user']; onSaved: () => void }) {
  const { t, locale } = useT();
  const toast = useToast();
  const online = useOnline();
  const [name, setName] = useState(user.name ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const trimmed = name.trim();
  const changed = trimmed !== (user.name ?? '');

  const save = async () => {
    if (trimmed.length < 2 || trimmed.length > 80) {
      setError(t('profile.details.nameInvalid'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await authService.updateProfile({ version: user.version, name: trimmed });
      toast.show(t('profile.details.saved'));
      onSaved();
    } catch (e) {
      const field = e instanceof ApiError ? e.errors?.find(x => x.field === 'name')?.message : undefined;
      setError(field ?? errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="glass p-4 sm:p-5">
      <form
        noValidate
        onSubmit={e => {
          e.preventDefault();
          void save();
        }}
      >
        <Input
          label={t('profile.details.name')}
          value={name}
          autoComplete="name"
          maxLength={80}
          error={error ?? undefined}
          onChange={e => setName(e.target.value)}
          disabled={!online}
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button type="submit" size="sm" loading={busy} disabled={!online || !changed}>
            {t('profile.details.save')}
          </Button>
          {!online && <NeedsInternet />}
        </div>
      </form>
      <p className="mt-4 text-[14px]">
        {t('profile.details.language')}{' '}
        <Link href={residentHref('/profile/language')} className="font-semibold underline">
          {LOCALE_NAMES[locale]}
        </Link>
      </p>
    </section>
  );
}
