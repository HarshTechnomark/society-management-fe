'use client';
import Link from 'next/link';
import { useId, type ReactNode } from 'react';
import { Icon } from '@/components/resident/shell/icons';
import { Main } from '@/components/common/Main';

export interface ProfileRow {
  key: string;
  href: string;
  label: string;
  sub?: string;
}

/** A titled glass group of Profile links (spec 11.10 "list groups"). Renders nothing when every row is hidden. */
export function ProfileGroup({
  title,
  rows,
  children,
}: {
  title: string;
  rows: ProfileRow[];
  children?: ReactNode;
}) {
  const id = useId();
  if (rows.length === 0 && !children) return null;
  return (
    <section aria-labelledby={id} className="mt-5">
      <h2 id={id} className="mb-2 px-1 text-[13px] font-bold uppercase tracking-wide text-muted">
        {title}
      </h2>
      <div className="glass overflow-hidden">
        {rows.length > 0 && (
          <ul>
            {rows.map(r => (
              <li key={r.key} className="border-b border-[var(--line)] last:border-0">
                <Link
                  href={r.href}
                  data-testid={`profile-row-${r.key}`}
                  className="flex min-h-[52px] items-center gap-3 px-4 py-3 hover:bg-white/50"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold">{r.label}</span>
                    {r.sub && <span className="block text-[12.5px] text-muted">{r.sub}</span>}
                  </span>
                  <span className="-rotate-90 text-muted">
                    <Icon name="chevron" size={18} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {children}
      </div>
    </section>
  );
}

/** Page frame of the Profile sub-screens: back link to Profile, title, optional lead. */
export function ProfilePage({
  title,
  lead,
  back = '/resident/profile',
  backLabel,
  children,
  testId,
}: {
  title: string;
  lead?: string;
  back?: string;
  backLabel: string;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <Main className="mx-auto w-full max-w-[720px] px-4 py-5 sm:px-6 sm:py-8" data-testid={testId}>
      <Link href={back} className="text-[13.5px] font-semibold underline">
        {backLabel}
      </Link>
      <h1 className="mt-2 text-[26px] font-bold tracking-tight max-[700px]:text-[22px]">{title}</h1>
      {lead && <p className="mt-1 text-[14px] text-muted">{lead}</p>}
      <div className="mt-4">{children}</div>
    </Main>
  );
}
