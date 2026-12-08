'use client';
import type { KpiAnomaly } from '@/types/reports';

/**
 * Anomaly flag on a KPI trend (Premium `reports.anomaly_flags`, F21, BR-24-42): when `anomaly.flagged`, one warning
 * line with the server's text ("Dues outstanding is ₹4.2 L above its 6-month average") and the z-score. Nothing when
 * the API sent no flag (Starter, fewer than 60 points, or within two standard deviations). Used by the trend drawer.
 */
export function AnomalyNote({ anomaly }: { anomaly: KpiAnomaly | null }) {
  if (!anomaly?.flagged) return null;
  const z = anomaly.zScore !== null && anomaly.zScore !== '' ? Number(anomaly.zScore) : null;
  return (
    <div
      role="note"
      data-testid="anomaly-note"
      className="flex items-start gap-2.5 rounded-[14px] bg-[#f6e6c9] px-3.5 py-2.5 text-[13.5px] text-[#6f4200]"
    >
      <svg
        aria-hidden="true"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        className="mt-0.5 shrink-0"
      >
        <path d="M12 3 2 21h20L12 3Z" strokeLinejoin="round" />
        <path d="M12 10v5M12 18v.5" strokeLinecap="round" />
      </svg>
      <p className="min-w-0">
        <span className="font-semibold">Unusual: </span>
        {anomaly.text || 'This figure is far from its 6-month average.'}
        {z !== null && Number.isFinite(z) && (
          <span className="ml-1 whitespace-nowrap tabular-nums opacity-80">(z-score {anomaly.zScore})</span>
        )}
      </p>
    </div>
  );
}
