'use client';
import { useT } from '@/lib/i18n';

export function BootSplash() {
  const { t } = useT();
  return (
    <main
      aria-busy="true"
      data-testid="gate-boot"
      className="flex min-h-[60dvh] items-center justify-center p-6"
    >
      <p className="text-[1.25rem] text-[var(--g-muted)]">{t('gate.boot.loading')}</p>
    </main>
  );
}
