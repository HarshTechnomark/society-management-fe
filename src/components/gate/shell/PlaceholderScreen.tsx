'use client';
import type { ReactNode } from 'react';
import { useT, type MessageKey } from '@/lib/i18n';

/** A plain full-height card: title, one line, optional actions. Used by the base placeholders and simple states. */
export function PlaceholderScreen({
  titleKey,
  textKey,
  children,
  testId,
}: {
  titleKey: MessageKey;
  textKey: MessageKey;
  children?: ReactNode;
  testId?: string;
}) {
  const { t } = useT();
  return (
    <main data-testid={testId} className="mx-auto flex min-h-[60dvh] max-w-2xl flex-col justify-center p-6">
      <section className="rounded-3xl border-[length:var(--g-border-w)] border-[var(--g-line)] bg-[var(--g-surface)] p-8">
        <h1 className="text-[2rem] font-bold">{t(titleKey)}</h1>
        <p className="mt-3 text-[1.25rem] text-[var(--g-muted)]">{t(textKey)}</p>
        {children && <div className="mt-6 flex flex-wrap gap-3">{children}</div>}
      </section>
    </main>
  );
}
