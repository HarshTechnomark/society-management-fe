'use client';
import { Chip } from '@/components/ui/Chip';
import { cx } from '@/components/ui/cx';
import type { Draw } from '@/types/parking.me';
import { DRAW_CHIP, GROUP_LABEL } from './format';

/** The masked label of another flat on the resident view (8.17). */
export const MASKED_LABEL = 'X-XXXX';

/**
 * A lottery result with "How was this decided?" (spec 11.1 View result, 11.2 lottery result; BR-19-57): seed, algorithm,
 * snapshot hash and every entry's hash, rank and slot, so anyone can recompute it. On the resident view other flats
 * read `X-XXXX` and the caller's own rows are marked.
 */
export function DrawResult({ draw, mine }: { draw: Draw; mine?: (unitLabel: string) => boolean }) {
  const [label, tone] = DRAW_CHIP[draw.drawStatus];
  const slots = draw.entries.filter(e => e.slotCode).length;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-[15px] font-bold">{draw.drawRef}</p>
        <Chip tone={tone}>{label}</Chip>
        {draw.drawnBy && <p className="text-[13px] text-muted">Run by {draw.drawnBy.name}</p>}
      </div>

      <section aria-labelledby={`how-${draw.drawKey}`} className="rounded-2xl bg-white/60 p-3.5">
        <h3 id={`how-${draw.drawKey}`} className="mb-1.5 text-[15px] font-bold">
          How was this decided?
        </h3>
        <ol className="list-decimal space-y-1 pl-5 text-[13.5px] text-ink-2">
          <li>
            Before the draw, the society published a seed text that nobody could know in advance:{' '}
            <q className="font-semibold text-ink">{draw.seedText}</q>.
          </li>
          <li>
            Every waiting flat got a code: the SHA-256 of the seed, a colon and its entry number (seed:entry).
            Nobody can choose or change it.
          </li>
          <li>
            Flats with no slot yet come first. Within each group, the smaller code wins. {slots}{' '}
            {slots === 1 ? 'slot' : 'slots'} went to the first {slots === 1 ? 'rank' : `${slots} ranks`}; the
            others stay in line for a slot that is declined.
          </li>
          <li>The same seed and entries always give the same result. You can check every code below.</li>
        </ol>
        <dl className="mt-3 grid gap-x-4 gap-y-1 text-[12.5px] sm:grid-cols-[auto_1fr]">
          <dt className="text-muted">Method</dt>
          <dd className="font-mono">{draw.algorithm}</dd>
          <dt className="text-muted">Entries fingerprint</dt>
          <dd className="break-all font-mono">{draw.snapshotHash}</dd>
        </dl>
      </section>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-[13.5px]">
          <caption className="sr-only">Lottery ranks of {draw.drawRef}</caption>
          <thead>
            <tr className="text-[12px] uppercase tracking-wide text-muted">
              <th scope="col" className="py-1.5 pr-3">
                Rank
              </th>
              <th scope="col" className="py-1.5 pr-3">
                Flat
              </th>
              <th scope="col" className="py-1.5 pr-3">
                Group
              </th>
              <th scope="col" className="py-1.5 pr-3">
                Entry
              </th>
              <th scope="col" className="py-1.5 pr-3">
                Code (SHA-256)
              </th>
              <th scope="col" className="py-1.5">
                Slot
              </th>
            </tr>
          </thead>
          <tbody>
            {draw.entries.map(e => {
              const own = !!mine && e.unitLabel !== MASKED_LABEL && mine(e.unitLabel);
              return (
                <tr
                  key={e.entryId}
                  className={cx('border-t border-[var(--line)]', own && 'bg-[#f6e6c9]/60 font-semibold')}
                >
                  <td className="py-1.5 pr-3">{e.rank}</td>
                  <td className="py-1.5 pr-3">
                    {e.unitLabel}
                    {own && <span className="ml-1.5 text-[12px] text-[#6f4200]">(your flat)</span>}
                  </td>
                  <td className="py-1.5 pr-3">{GROUP_LABEL[e.priorityGroup]}</td>
                  <td className="py-1.5 pr-3 font-mono">{e.entryId}</td>
                  <td className="py-1.5 pr-3 font-mono text-[12px]">
                    <span className="block max-w-[260px] break-all">{e.drawHash}</span>
                  </td>
                  <td className="py-1.5">{e.slotCode ?? <span className="text-muted">In line</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
