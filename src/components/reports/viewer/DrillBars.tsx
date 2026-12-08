'use client';
import Link from 'next/link';

export interface BarItem {
  label: string;
  value: number;
  /** The value as shown ("₹1,20,000.00"). */
  text: string;
  /** Drill target; null renders a plain bar. */
  href: string | null;
}

/**
 * One measure as horizontal bars (single hue, label and value always written next to the bar, so nothing depends on
 * colour and the list doubles as the table view). Each bar with an `href` is a drill link (spec 11.2, US-24-02).
 * Works the same on phones: rows stack, no hover needed.
 */
export function DrillBars({
  title,
  items,
  empty = 'No data yet',
}: {
  title: string;
  items: BarItem[];
  empty?: string;
}) {
  const max = Math.max(0, ...items.map(i => i.value));
  return (
    <figure className="min-w-0">
      <figcaption className="mb-2 text-[14px] font-bold">{title}</figcaption>
      {items.length === 0 ? (
        <p className="text-[13px] text-muted">{empty}</p>
      ) : (
        <ul aria-label={title} className="flex flex-col gap-2">
          {items.map((i, n) => {
            const pct = max > 0 ? Math.max(0, (i.value / max) * 100) : 0;
            const inner = (
              <>
                <span className="flex items-baseline justify-between gap-2 text-[12.5px]">
                  <span className="truncate">{i.label}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{i.text}</span>
                </span>
                <span
                  className="mt-1 block h-2 w-full rounded-[4px] bg-[rgba(20,35,44,0.08)]"
                  aria-hidden="true"
                >
                  <span
                    className="block h-2 rounded-[4px] bg-[var(--navy)]"
                    style={{ width: `${pct > 0 ? Math.max(pct, 2) : 0}%` }}
                  />
                </span>
              </>
            );
            return (
              <li key={`${n}-${i.label}`}>
                {i.href ? (
                  <Link href={i.href} className="block rounded-[8px] px-1 py-0.5 hover:bg-white/70">
                    {inner}
                  </Link>
                ) : (
                  <div className="px-1 py-0.5">{inner}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </figure>
  );
}
