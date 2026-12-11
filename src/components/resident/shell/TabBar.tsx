'use client';
import Link from 'next/link';
import { cx } from '@/components/ui/cx';
import { useT } from '@/lib/i18n';
import type { TabKey } from '@/types/resident';
import { Icon } from './icons';
import { TABS } from './tabs';

/**
 * Phone (≤ 1000 px): the floating glass tab bar (spec 11.1, V2 Liquid Glass). `nav` with `aria-current` on the active
 * tab (11.16); labels wrap to two lines at most for long Marathi and Gujarati words.
 */
export function TabBar({ tabs, active }: { tabs: TabKey[]; active: TabKey }) {
  const { t } = useT();
  if (tabs.length === 0) return null;
  return (
    <nav
      aria-label={t('shell.nav.label')}
      data-testid="resident-tabbar"
      className="glass fixed inset-x-2 bottom-[max(8px,env(safe-area-inset-bottom))] z-40 px-1.5 py-1.5 shadow-[0_8px_30px_rgba(20,35,44,0.16)]"
    >
      <ul className="grid" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
        {tabs.map(key => {
          const tab = TABS[key];
          const on = key === active;
          return (
            <li key={key}>
              <Link
                href={tab.href}
                aria-current={on ? 'page' : undefined}
                className={cx(
                  'flex min-h-[48px] min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-[20px] px-0.5 py-1 text-center text-[0.6875rem] font-semibold leading-tight motion-reduce:transition-none',
                  on ? 'bg-navy text-[#FDF8EE]' : 'text-ink-2 hover:bg-white/60',
                )}
              >
                <Icon name={key} size={20} />
                <span className="line-clamp-2 break-words">{t(tab.labelKey)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
