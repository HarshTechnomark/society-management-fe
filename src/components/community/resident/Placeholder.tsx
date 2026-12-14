'use client';
/**
 * Shared bits of the base skeleton screens: a row card linking to a detail page, and the "being built" note a form
 * skeleton shows until its part replaces it. Parts may keep `RowCard` for their own lists.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { useT } from '@/lib/i18n';
import { residentHref } from '@/lib/resident/routes';
import { StatusChip } from '../shared/Chips';

export function RowCard({
  href,
  title,
  status,
  meta,
}: {
  href: string;
  title: string;
  status?: string;
  meta?: ReactNode;
}) {
  return (
    <Link href={href} className="glass flex flex-col gap-1.5 p-4 hover:bg-white/80 focus-visible:outline-2">
      <span className="flex items-start justify-between gap-2">
        <span className="line-clamp-2 text-[15px] font-bold">{title}</span>
        {status && <StatusChip status={status} />}
      </span>
      {meta && <span className="text-[12.5px] text-muted">{meta}</span>}
    </Link>
  );
}

/** Placeholder body of a form or detail section whose part is not merged yet. */
export function BeingBuilt({ back }: { back: string }) {
  const { t } = useT();
  return (
    <div className="glass flex flex-col items-start gap-3 p-5" data-testid="community-being-built">
      <p className="text-[14px] text-muted">{t('community.placeholder')}</p>
      <Link href={residentHref(back)}>
        <Button size="sm" variant="glass">
          {t('community.action.back')}
        </Button>
      </Link>
    </div>
  );
}

/** The primary "create" action in a frame header (only when `/community/config` allows it). */
export function CreateLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={residentHref(href)}
      className="inline-flex min-h-[40px] items-center rounded-full bg-navy px-4 text-[14px] font-semibold text-[#FDF8EE]"
    >
      {label}
    </Link>
  );
}
