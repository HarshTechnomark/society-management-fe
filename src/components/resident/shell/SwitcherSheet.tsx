'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Chip } from '@/components/ui/Chip';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { cx } from '@/components/ui/cx';
import { ApiError } from '@/lib/apiClient';
import { useMe } from '@/lib/auth';
import { useT } from '@/lib/i18n';
import { inr } from '@/lib/money';
import { useAppConfig } from '@/lib/resident/appConfig';
import { useOnline } from '@/lib/resident/online';
import { RESIDENT_PREFIX, residentHref } from '@/lib/resident/routes';
import { switchSociety, useActiveUnit } from '@/lib/resident/units';
import type { MyUnit } from '@/types/resident';
import { Icon } from './icons';

/**
 * The society and flat switcher (spec 25 section 11.3): bottom sheet on phone, dialog on desktop (focus trap, 11.16).
 * Flats: `PUT /me/active-unit` in the background and the current tab reloads. Societies: `POST /auth/switch-society`,
 * then `app-config` and units (BR-25-11). Switching society needs the network; switching flat does not.
 */
export function SwitcherSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useT();
  const { me } = useMe(false);
  const { config } = useAppConfig();
  const { units, activeUnitId, setActiveUnit, error } = useActiveUnit();
  const online = useOnline();
  const router = useRouter();
  const { show } = useToast();
  const [busy, setBusy] = useState<number | null>(null);
  const [locked, setLocked] = useState(false);

  // `GET /me/units` failed (offline, BFF not served): the flats of `app-config` still let the resident switch.
  const flats: MyUnit[] =
    units ??
    (config?.units ?? []).map(u => ({
      ...u,
      buildingName: null,
      isDefault: false,
      outstandingPaise: null,
      overduePaise: null,
      pendingVisitors: 0,
    }));
  const others = (me?.memberships ?? []).filter(
    m => m.societyId !== me?.activeSocietyId && m.status.toUpperCase() === 'ACTIVE',
  );
  const attention = new Map((config?.attention ?? []).map(a => [a.societyId, a]));

  const chooseFlat = (u: MyUnit) => {
    setActiveUnit(u.unitId);
    onClose();
    router.refresh();
  };

  const chooseSociety = async (societyId: number, name: string) => {
    setBusy(societyId);
    try {
      await switchSociety(societyId);
      show(t('switcher.switchedSociety', { society: name }));
      onClose();
      router.push(RESIDENT_PREFIX);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'SUPPORT_SESSION_LOCKED') {
        setLocked(true);
        show(t('switcher.supportLocked'), 'warning');
      } else if (e instanceof ApiError && e.code === 'MEMBERSHIP_NOT_ACTIVE')
        show(t('switcher.membershipInactive', { society: name }), 'error');
      else show(e instanceof ApiError ? e.message : t('errors.NETWORK'), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t('switcher.title')}>
      <section aria-labelledby="sw-flats">
        <h3 id="sw-flats" className="mb-2 text-[13px] font-bold uppercase tracking-wide text-muted">
          {t('switcher.flats')}
        </h3>
        {error && !units && flats.length === 0 ? (
          <p className="text-[14px] text-muted">{t('switcher.loadFailed')}</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {flats.map(u => {
              const on = u.unitId === activeUnitId;
              return (
                <li key={u.unitId}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => chooseFlat(u)}
                    className={cx(
                      'flex min-h-[52px] w-full items-center gap-3 rounded-[18px] px-3 py-2 text-left',
                      on ? 'bg-white/80 ring-2 ring-navy' : 'bg-white/50 hover:bg-white/80',
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-bold">{u.label}</span>
                      {u.buildingName && (
                        <span className="block text-[12.5px] text-muted">{u.buildingName}</span>
                      )}
                    </span>
                    <Chip>{t(`relation.${u.relation}`)}</Chip>
                    {u.outstandingPaise !== null && u.outstandingPaise > 0 && (
                      <span className="text-[13px] font-semibold">
                        {t('switcher.due')} {inr(u.outstandingPaise)}
                      </span>
                    )}
                    {u.pendingVisitors > 0 && (
                      <Chip tone="warn">{t('switcher.pending', { count: u.pendingVisitors })}</Chip>
                    )}
                    {on && (
                      <span className="text-navy" title={t('switcher.active')}>
                        <Icon name="check" size={18} />
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {others.length > 0 && !locked && (
        <section aria-labelledby="sw-soc" className="mt-5">
          <h3 id="sw-soc" className="mb-2 text-[13px] font-bold uppercase tracking-wide text-muted">
            {t('switcher.societies')}
          </h3>
          <ul className="flex flex-col gap-1.5">
            {others.map(m => {
              const a = attention.get(m.societyId);
              return (
                <li key={m.societyId}>
                  <button
                    type="button"
                    disabled={!online || busy !== null}
                    onClick={() => void chooseSociety(m.societyId, m.societyName)}
                    className="flex min-h-[52px] w-full items-center gap-3 rounded-[18px] bg-white/50 px-3 py-2 text-left hover:bg-white/80 disabled:opacity-60"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-bold">{m.societyName}</span>
                      {m.city && <span className="block text-[12.5px] text-muted">{m.city}</span>}
                    </span>
                    <Chip>{m.roleName}</Chip>
                    {a && a.unread > 0 && (
                      <Chip tone="info">{t('switcher.unread', { count: a.unread })}</Chip>
                    )}
                    {a && a.pendingVisitors > 0 && (
                      <Chip tone="warn">{t('switcher.pending', { count: a.pendingVisitors })}</Chip>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          {!online && <p className="mt-2 text-[13px] text-warn">{t('offline.needsInternet')}</p>}
        </section>
      )}

      <div className="mt-5 flex flex-wrap gap-3 text-[14px] font-semibold">
        <Link href={residentHref('/join')} onClick={onClose} className="underline">
          {t('switcher.join')}
        </Link>
        <Link href={residentHref('/profile/home')} onClick={onClose} className="underline">
          {t('switcher.manage')}
        </Link>
      </div>
    </Modal>
  );
}
