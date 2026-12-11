'use client';
/**
 * Opens a deep link with the switch rules of spec 25 section 11.12 and 11.14: another society → `switch-society` first
 * (toast "Switched to …" or "You are not a member of that society" and Home); a flat → make it active, or Home with
 * "You no longer have access to that flat". Used by the inbox, push clicks (part d) and `?s=&u=` links.
 */
import { useRouter } from 'next/navigation';
import { useCallback } from 'react';
import { useToast } from '@/components/ui/Toast';
import { getMe } from '@/lib/auth';
import { t } from '@/lib/i18n';
import { RESIDENT_PREFIX } from './routes';
import { resolveDeepLink } from './deepLinks';
import { loadUnits, setActiveUnit, switchSociety, unitsStore } from './units';

export function useDeepLinkRouter(): (deepLink: string | null | undefined) => Promise<string> {
  const router = useRouter();
  const { show } = useToast();
  return useCallback(
    async raw => {
      const link = resolveDeepLink(raw);
      const me = getMe();
      let target = link.href;
      if (link.societyId && me && link.societyId !== me.activeSocietyId) {
        const m = me.memberships.find(x => x.societyId === link.societyId);
        try {
          if (!m) throw new Error('not a member');
          await switchSociety(link.societyId);
          const unit = link.unitId ? unitsStore.get().units?.find(u => u.unitId === link.unitId) : null;
          show(
            unit
              ? t('switcher.switched', { society: m.societyName, unit: unit.label })
              : t('switcher.switchedSociety', { society: m.societyName }),
            'success',
          );
        } catch {
          show(t('switcher.notMember'), 'warning');
          target = RESIDENT_PREFIX;
        }
      }
      if (link.unitId && target !== RESIDENT_PREFIX) {
        const units = (await loadUnits()) ?? [];
        if (units.some(u => u.unitId === link.unitId)) setActiveUnit(link.unitId);
        else {
          show(t('switcher.unitGoneGeneric'), 'warning');
          target = RESIDENT_PREFIX;
        }
      }
      router.push(target);
      return target;
    },
    [router, show],
  );
}
