'use client';
import type { ReactNode } from 'react';
import { Avatar } from '@/components/access/Avatar';
import { Chip } from '@/components/ui/Chip';
import { cx } from '@/components/ui/cx';
import type { GatePerson } from '@/types/staff';
import { VERIFICATION_CHIP, personLabel } from '../format';
import { cardWarnings, type Warning } from './gateFormat';

const WARN: Record<Warning['tone'], string> = {
  bad: 'bg-[#8a1d17] text-white',
  warn: 'bg-[#f6e6c9] text-[#6f4200]',
  info: 'bg-[#d8ebf3] text-[#0a4a63]',
};

/**
 * Spec 11.3 Person card: large initials, name, type or category, flats served, today's schedule, verification badge,
 * inside status and the 5.4 warnings. A blacklisted person gets the red full-width "Blocked" card.
 */
export function PersonCard({
  person,
  actions,
  compact,
}: {
  person: GatePerson;
  actions?: ReactNode;
  compact?: boolean;
}) {
  const blocked = person.blockReason === 'BLACKLISTED' || person.status === 'BLACKLISTED';
  const warnings = cardWarnings(person);
  const [vLabel, vTone] = VERIFICATION_CHIP[person.verificationStatus] ?? [
    person.verificationStatus,
    'neutral',
  ];
  return (
    <article
      role={blocked ? 'alert' : 'status'}
      aria-label={`${person.name}, ${personLabel(person.label)}`}
      data-blocked={blocked ? 'true' : 'false'}
      className={cx(
        'rounded-[22px] p-4',
        blocked ? 'bg-[#8a1d17] text-white' : 'glass',
        compact ? '' : 'sm:p-6',
      )}
    >
      {blocked && <p className="mb-3 text-center text-[30px] font-extrabold tracking-wide">BLOCKED</p>}
      <div className="flex items-start gap-3">
        <div className={compact ? '' : 'scale-150 p-2'}>
          <Avatar name={person.name} />
        </div>
        <div className="min-w-0 flex-1">
          <p className={cx('font-bold', compact ? 'text-[17px]' : 'text-[24px]')}>{person.name}</p>
          <p className={cx('text-[14px]', blocked ? 'text-white/90' : 'text-ink-2')}>
            {personLabel(person.label)} · {person.personType === 'STAFF' ? 'Society staff' : 'Domestic help'}
            {person.mobile ? ` · ${person.mobile}` : ''}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <Chip tone={vTone}>Police: {vLabel}</Chip>
            {person.insideNow ? <Chip tone="info">Inside now</Chip> : <Chip tone="neutral">Outside</Chip>}
          </div>
        </div>
      </div>
      {person.units.length > 0 && (
        <p className="mt-3 text-[15px]">
          <span className={blocked ? 'text-white/80' : 'text-muted'}>Flats: </span>
          <span className="font-semibold">{person.units.join(', ')}</span>
        </p>
      )}
      {person.todaySchedule.length > 0 && (
        <p className="mt-1 text-[15px]">
          <span className={blocked ? 'text-white/80' : 'text-muted'}>Today: </span>
          <span className="font-semibold tabular-nums">
            {person.todaySchedule
              .map(s => `${s.unitLabel ? `${s.unitLabel} ` : ''}${s.from}-${s.to}`)
              .join(', ')}
          </span>
        </p>
      )}
      {warnings.length > 0 && (
        <ul aria-label="Warnings" className="mt-3 flex flex-col gap-1.5">
          {warnings.map(w => (
            <li
              key={w.text}
              className={cx(
                'rounded-xl px-3 py-2 text-[14.5px] font-semibold',
                blocked && w.tone === 'bad' ? 'bg-white/15 text-white' : WARN[w.tone],
              )}
            >
              {w.text}
            </li>
          ))}
        </ul>
      )}
      {actions && <div className="mt-4 flex flex-wrap gap-2">{actions}</div>}
    </article>
  );
}
