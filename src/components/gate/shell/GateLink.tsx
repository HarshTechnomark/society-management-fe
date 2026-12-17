'use client';
/**
 * Console links (Home tiles, "← Home", the roll-call banner): plain `next/link` while online; offline the click moves
 * with a full page load through the service worker, or stays when no worker controls the page
 * (`lib/gate/navigation.ts`), so an offline move never fetches an RSC payload. No app router needed.
 */
import Link from 'next/link';
import type { ComponentProps, MouseEvent } from 'react';
import { useT, type MessageKey } from '@/lib/i18n';
import { offlineLinkClick } from '@/lib/gate/navigation';

type Props = Omit<ComponentProps<typeof Link>, 'href'> & { href: string };

export function GateLink({ href, onClick, ...rest }: Props) {
  return (
    <Link
      href={href}
      {...rest}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(e);
        offlineLinkClick(e, href);
      }}
    />
  );
}

/** "← Home" on every console screen. */
export function HomeButton({ labelKey = 'gate.visitor.home' }: { labelKey?: MessageKey }) {
  const { t } = useT();
  return (
    <GateLink href="/gate" className="g-btn" data-testid="gate-home-link">
      ← {t(labelKey)}
    </GateLink>
  );
}
