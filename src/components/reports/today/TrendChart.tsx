'use client';
import type { KpiAnomaly, KpiUnit, TrendPoint } from '@/types/reports';
import { dateText, unitValue } from '../format';

/**
 * A small line chart of one KPI over time (spec 8.2): oldest left, missing days break the line, labelled ends,
 * min / max in the caption and a text summary for screen readers. A flagged anomaly marks the latest point.
 */
export function TrendChart({
  points,
  unit,
  label,
  anomaly,
}: {
  points: TrendPoint[];
  unit: KpiUnit;
  label: string;
  anomaly?: KpiAnomaly | null;
}) {
  const sorted = [...points].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const known = sorted.filter((p): p is { date: string; value: number } => p.value !== null);
  if (known.length === 0)
    return (
      <p className="text-[13.5px] text-muted">
        No figures for this period yet. Figures are saved once a day.
      </p>
    );
  const W = 320;
  const H = 120;
  const pad = 8;
  const vals = known.map(p => p.value);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const n = sorted.length;
  const x = (i: number) => pad + (n === 1 ? (W - 2 * pad) / 2 : (i * (W - 2 * pad)) / (n - 1));
  const y = (v: number) => H - pad - ((v - min) / span) * (H - 2 * pad);
  let d = '';
  let pen = false;
  sorted.forEach((p, i) => {
    if (p.value === null) {
      pen = false;
      return;
    }
    d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)} `;
    pen = true;
  });
  const first = known[0];
  const last = known[known.length - 1];
  const lastIdx = sorted.lastIndexOf(last);
  const v = (n2: number) => unitValue(n2, unit, true);
  const flagged = !!anomaly?.flagged;
  const summary =
    `${label} from ${dateText(first.date)} (${v(first.value)}) to ${dateText(last.date)} (${v(last.value)}). ` +
    `Lowest ${v(min)}, highest ${v(max)}.${flagged ? ' Latest value flagged as unusual.' : ''}`;
  return (
    <figure data-testid="trend-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} className="h-36 w-full">
        <line x1={pad} x2={W - pad} y1={H - pad} y2={H - pad} stroke="currentColor" opacity="0.15" />
        <path
          d={d.trim()}
          fill="none"
          stroke="#8a6d2b"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <circle
          cx={x(lastIdx)}
          cy={y(last.value)}
          r={flagged ? 5 : 3.5}
          fill={flagged ? '#8a1d17' : '#8a6d2b'}
          data-testid={flagged ? 'anomaly-mark' : undefined}
        />
      </svg>
      <figcaption className="flex flex-wrap justify-between gap-x-3 text-[12.5px] text-muted">
        <span>
          {dateText(first.date)} · {v(first.value)}
        </span>
        <span>
          Low {v(min)} · High {v(max)}
        </span>
        <span>
          {dateText(last.date)} · {v(last.value)}
        </span>
      </figcaption>
    </figure>
  );
}
