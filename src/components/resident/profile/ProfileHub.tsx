'use client';
import { AccountActions } from '@/components/resident/shell/AccountActions';
import { visibleDestinations } from '@/components/resident/destinations';
import { Chip } from '@/components/ui/Chip';
import { useMe } from '@/lib/auth';
import { LOCALE_NAMES, useT, type MessageKey } from '@/lib/i18n';
import { useAppConfig } from '@/lib/resident/appConfig';
import { usePreferences } from '@/lib/resident/preferences';
import { residentHref } from '@/lib/resident/routes';
import { maskMobile } from '@/lib/validation';
import type { AppFeatures } from '@/types/resident';
import { PushCard } from '@/components/resident/pwa/PushPrompt';
import { NotificationQuickToggles } from './NotificationQuickToggles';
import { ProfileGroup, type ProfileRow } from './ProfileList';
import { Main } from '@/components/common/Main';

type RowDef = { key: string; path: string; show: boolean; sub?: string };

/**
 * Profile tab entry (spec 25 sections 11.10, 11.11): header card (photo or initials, name, masked own mobile, flats and
 * roles, society), then list groups. Every entry comes from `app-config.features` or the permission-checked
 * destinations, never from a role name (BR-25-12), so owners, tenants, family members and caretakers each see their
 * own set. Notification quick toggles sit in the Notifications group; Sign out and Open other app stay at the end.
 */
export function ProfileHub() {
  const { t, locale } = useT();
  const { me } = useMe();
  const { config } = useAppConfig();
  const { prefs } = usePreferences();
  const f: AppFeatures = config?.features ?? {};
  const closed = config?.society?.status === 'CLOSED';
  const hasSociety = !!config?.society && !closed;
  const dest = new Set(visibleDestinations(me, 'PROFILE').map(d => d.href));
  const can = (path: string) => dest.has(residentHref(path));
  const requests = !!(f.moveRequests || f.renovationPermits || f.ownershipTransfer);

  const rows = (defs: RowDef[]): ProfileRow[] =>
    defs
      .filter(d => d.show)
      .map(d => ({
        key: d.key,
        href: residentHref(d.path),
        label: t(`profile.row.${d.key}` as MessageKey),
        sub: d.sub ?? t(`profile.row.${d.key}.sub` as MessageKey),
      }));

  const account = rows([
    { key: 'details', path: '/profile/details', show: true },
    {
      key: 'language',
      path: '/profile/language',
      show: true,
      sub: LOCALE_NAMES[prefs?.language ?? locale],
    },
    { key: 'appearance', path: '/profile/appearance', show: true },
    { key: 'security', path: '/profile/security', show: true },
    { key: 'privacy', path: '/profile/privacy', show: true },
  ]);
  const home = rows([
    { key: 'household', path: '/profile/home', show: hasSociety && !!f.household },
    {
      key: 'joinRequests',
      path: '/profile/home/join-requests',
      show: hasSociety && !!f.household && can('/profile/home/join-requests'),
    },
    { key: 'tenancy', path: '/profile/tenancy', show: hasSociety && !!f.tenancies },
    { key: 'vehicles', path: '/profile/vehicles', show: hasSociety && !!f.vehicles },
    { key: 'parking', path: '/profile/parking', show: hasSociety && !!f.vehicles },
    { key: 'pets', path: '/profile/pets', show: hasSociety && !!f.pets },
    { key: 'requests', path: '/profile/requests', show: hasSociety && requests },
    { key: 'documents', path: '/profile/documents', show: hasSociety && can('/profile/documents') },
    { key: 'membership', path: '/profile/membership', show: hasSociety && can('/profile/membership') },
  ]);
  const app = rows([
    { key: 'install', path: '/profile/install', show: true },
    { key: 'about', path: '/profile/about', show: true },
    { key: 'help', path: '/help', show: hasSociety },
    { key: 'join', path: '/join', show: !closed },
  ]);
  const notifications = rows([{ key: 'notifications', path: '/profile/notifications', show: true }]);

  const name = me?.user.name ?? '';
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(w => w[0]!.toUpperCase())
      .join('') || '?';
  const units = config?.units ?? [];

  return (
    <Main className="mx-auto w-full max-w-[720px] px-4 py-5 sm:px-6 sm:py-8" data-testid="profile-hub">
      <h1 className="sr-only">{t('tab.profile')}</h1>
      <section className="glass flex items-center gap-4 p-4 sm:p-5" aria-label={t('profile.header.label')}>
        <span
          aria-hidden="true"
          className="inline-flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-navy text-[22px] font-bold text-[#FDF8EE]"
        >
          {initials}
        </span>
        <div className="min-w-0">
          <p className="truncate text-[20px] font-bold">{name}</p>
          {me?.user.mobile && <p className="text-[13.5px] text-muted">{maskMobile(me.user.mobile)}</p>}
          {config?.society && <p className="text-[13.5px]">{config.society.name}</p>}
          {units.length > 0 && (
            <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label={t('profile.header.flats')}>
              {units.map(u => (
                <li key={u.unitId}>
                  <Chip tone={u.relation === 'FAMILY' || u.relation === 'CARETAKER' ? 'warn' : 'neutral'}>
                    {u.label} · {t(`relation.${u.relation}` as MessageKey)}
                  </Chip>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <ProfileGroup title={t('profile.group.account')} rows={account} />
      <ProfileGroup title={t('profile.group.home')} rows={home} />
      <ProfileGroup title={t('profile.group.notifications')} rows={notifications}>
        <div className="border-t border-[var(--line)]">
          <NotificationQuickToggles />
        </div>
        {/* part d: this device's push permission and subscription (6.2); the toggles above are module 16 categories */}
        <div className="border-t border-[var(--line)] p-3">
          <PushCard />
        </div>
      </ProfileGroup>
      <ProfileGroup title={t('profile.group.app')} rows={app} />

      <div className="mt-6 flex justify-center">
        <AccountActions />
      </div>
    </Main>
  );
}
