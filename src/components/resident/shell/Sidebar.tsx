'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { cx } from '@/components/ui/cx';
import { useT } from '@/lib/i18n';
import type { TabKey } from '@/types/resident';
import { Icon } from './icons';
import { TABS } from './tabs';

/** Desktop (≥ 1001 px): the same six items in a left sidebar (spec 11.1); `footer` holds the account actions. */
export function Sidebar({ tabs, active, footer }: { tabs: TabKey[]; active: TabKey; footer?: ReactNode }) {
  const { t } = useT();
  return (
    <aside
      className="sticky top-0 flex h-screen w-[236px] shrink-0 flex-col gap-4 p-4"
      data-testid="resident-sidebar"
    >
      <p className="px-3 pt-2 text-[1.125rem] font-bold tracking-tight">{t('shell.appName')}</p>
      {tabs.length > 0 && (
        <nav aria-label={t('shell.nav.label')} className="glass p-2">
          <ul className="flex flex-col gap-1">
            {tabs.map(key => {
              const tab = TABS[key];
              const on = key === active;
              return (
                <li key={key}>
                  <Link
                    href={tab.href}
                    aria-current={on ? 'page' : undefined}
                    className={cx(
                      'flex min-h-[44px] items-center gap-3 rounded-[18px] px-3 py-2 text-[0.9375rem] font-semibold',
                      on ? 'bg-navy text-[#FDF8EE]' : 'text-ink-2 hover:bg-white/60',
                    )}
                  >
                    <Icon name={key} />
                    {t(tab.labelKey)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
      {/* module 30 assistant entry goes here later (spec 17 decision 6) */}
      <div className="mt-auto flex flex-col gap-2">{footer}</div>
    </aside>
  );
}
