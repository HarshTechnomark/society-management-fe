'use client';
/**
 * Onboarding tips on Home (spec 25 section 11.5, 8.4 tip rules): one tip at a time with progress dots, an Open link and
 * Dismiss. Dismiss hides the tip at once and calls `PATCH /me/preferences { dismissedTips: [key] }` (adds); on failure
 * the tip comes back with a toast. The `simpleMode` tip (offered when a care flag exists) can switch simple mode on.
 * The server only sends tips that are not dismissed and still true; first run shows "Welcome to <society>".
 */
import Link from 'next/link';
import { useState } from 'react';
import { Button, buttonClasses } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { cx } from '@/components/ui/cx';
import { useT, type MessageKey } from '@/lib/i18n';
import { resolveDeepLink } from '@/lib/resident/deepLinks';
import { updatePreferences } from '@/lib/resident/preferences';
import { TIP_KEYS, type TipKey, type TipsCard as TipsData } from '@/types/resident';
import { errorText } from '../states/errorKey';
import { CardFrame } from './cards';
import { InstallTipAction, useInstallOffer } from './slots';

const isTip = (k: string): k is TipKey => (TIP_KEYS as readonly string[]).includes(k);

export function TipsCard({
  card,
  welcome,
  onSimpleMode,
}: {
  card: TipsData;
  /** Society name when Home has nothing else to show (first run). */
  welcome: string | null;
  onSimpleMode?: () => void;
}) {
  const { t } = useT();
  const { show } = useToast();
  const [gone, setGone] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const installOffer = useInstallOffer();
  const items = card.items.filter(i => isTip(i.key) && !gone.includes(i.key));
  if (!items.length) return null;
  const at = Math.min(index, items.length - 1);
  const tip = items[at];
  const title = t(`tips.${tip.key}.title` as MessageKey);

  const dismiss = async () => {
    const key = tip.key as TipKey;
    setGone(g => [...g, key]);
    try {
      await updatePreferences({ dismissedTips: [key] });
    } catch (e) {
      setGone(g => g.filter(k => k !== key));
      show(`${t('tips.dismissFailed')} ${errorText(e)}`, 'error');
    }
  };

  const turnOnSimple = async () => {
    setBusy(true);
    try {
      await updatePreferences({ simpleMode: true });
      onSimpleMode?.();
    } catch (e) {
      show(errorText(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <CardFrame
      id="tips"
      title={welcome ? t('home.tips.welcome', { society: welcome }) : t('home.tips.title')}
    >
      <div aria-live="polite" className="flex flex-col gap-2">
        <p className="text-[15px] font-semibold">{title}</p>
        <p className="text-[13.5px] text-muted">{t(`tips.${tip.key}.text` as MessageKey)}</p>
        {tip.key === 'installApp' && installOffer && <InstallTipAction />}
        <div className="mt-1 flex flex-wrap items-center gap-3">
          {tip.key === 'simpleMode' ? (
            <Button size="sm" loading={busy} onClick={() => void turnOnSimple()}>
              {t('tips.simpleMode.turnOn')}
            </Button>
          ) : (
            tip.deepLink &&
            !(tip.key === 'installApp' && installOffer) && (
              <Link href={resolveDeepLink(tip.deepLink).href} className={buttonClasses('primary', 'sm')}>
                {t('tips.open')}
              </Link>
            )
          )}
          <Button
            size="sm"
            variant="ghost"
            className="min-h-[44px]"
            onClick={() => void dismiss()}
            aria-label={t('tips.dismissLabel', { title })}
          >
            {t('tips.dismiss')}
          </Button>
        </div>
      </div>
      {items.length > 1 && (
        <div
          className="mt-2 flex items-center gap-1"
          role="group"
          aria-label={t('tips.progress', { index: at + 1, total: items.length })}
        >
          {items.map((i, n) => (
            <button
              key={i.key}
              type="button"
              onClick={() => setIndex(n)}
              aria-label={t('tips.goTo', { index: n + 1 })}
              aria-current={n === at || undefined}
              className="grid h-11 w-11 place-items-center"
            >
              <span className={cx('block h-2 w-2 rounded-full', n === at ? 'bg-navy' : 'bg-black/20')} />
            </button>
          ))}
        </div>
      )}
    </CardFrame>
  );
}
