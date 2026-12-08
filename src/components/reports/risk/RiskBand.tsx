'use client';
import { Chip } from '@/components/ui/Chip';
import type { RiskBand as Band } from '@/types/reports';
import { RISK_BAND_CHIP, riskBandOf } from '../format';

/**
 * Default risk score cell (Premium `reports.default_risk_score`, F22): score 0-100 with its band chip
 * (`riskBandOf(score)` when the row has no `band`) and the "Advisory only" hint. The score never triggers any action
 * (BR-24-45); it is shown only on the `advanced.default_risk` report.
 */
export function RiskBand({ score, band }: { score: number; band?: Band | null }) {
  const valid = Number.isFinite(score);
  const s = valid ? Math.min(100, Math.max(0, Math.round(score))) : null;
  const b: Band | null = band && band in RISK_BAND_CHIP ? band : s === null ? null : riskBandOf(s);
  const [label, tone] = b ? RISK_BAND_CHIP[b] : ['-', 'neutral' as const];
  return (
    <span
      data-testid="risk-band"
      className="inline-flex flex-wrap items-center gap-1.5"
      title="Advisory only. This score never triggers a fine, reminder or block."
    >
      <span className="font-semibold tabular-nums">{s ?? '-'}</span>
      {b && (
        <Chip tone={tone} className="py-0">
          {label}
          <span className="sr-only"> risk</span>
        </Chip>
      )}
      <span className="text-[11.5px] text-muted">Advisory only</span>
    </span>
  );
}
