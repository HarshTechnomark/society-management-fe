'use client';
/** Guard tiles with photo or initials and a status line (icon + word, never colour only). */
import type { ReactNode } from 'react';
import { useT } from '@/lib/i18n';
import type { GuardTile } from '@/types/gate';

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(p => p[0]!.toUpperCase())
    .join('');

export function GuardTileButton({
  tile,
  onPick,
  disabled,
  status,
}: {
  tile: GuardTile;
  onPick: (tile: GuardTile) => void;
  disabled?: boolean;
  status?: ReactNode;
}) {
  const { t } = useT();
  return (
    <button
      type="button"
      data-testid={`gate-guard-${tile.userId}`}
      disabled={disabled}
      onClick={() => onPick(tile)}
      className="g-tile flex flex-col items-center justify-center gap-2 p-3 text-center disabled:opacity-60"
    >
      {tile.photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed file URL from the API, no optimiser on the gate
        <img
          src={tile.photoUrl}
          alt={t('gate.login.photoAlt', { name: tile.name })}
          className="h-16 w-16 rounded-full object-cover"
        />
      ) : (
        <span
          aria-hidden
          className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--g-surface-2)] text-[1.5rem] font-bold"
        >
          {initials(tile.name)}
        </span>
      )}
      <span className="text-[1.125rem] font-bold leading-tight">{tile.name}</span>
      {status}
    </button>
  );
}
