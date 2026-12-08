'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Switch } from '@/components/ui/Switch';
import { exportsService } from '@/services/reports.exports';
import { EXPORT_FORMATS, type ExportFormat, type ReportSetup } from '@/types/reports';
import { FORMAT_LABEL, reportsError } from '../format';
import { useReportsCaps } from '../hooks';
import { ExportProgress } from './ExportProgress';
import { exportParams, fittingFormats } from './exportParts';

/**
 * Spec 11.3 Export menu: CSV, Excel and PDF of `formats` (hidden without `reports.reports.export` +
 * `reports.async_exports`). Starts `POST /reports/:reportKey/export` with the viewer's filters, columns and sort
 * (never paging, BR-24-16); "Show phone numbers" only with `residents.contacts.view` (the API client asks for a recent
 * login on `401 REAUTH_REQUIRED`). `422 EXPORT_TOO_LARGE` offers the formats that fit. Then the progress toast.
 */
export function ExportMenu({ setup, formats }: { setup: ReportSetup; formats: ExportFormat[] }) {
  const caps = useReportsCaps();
  const [open, setOpen] = useState(false);
  const [unmasked, setUnmasked] = useState(false);
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const [error, setError] = useState<{ text: string; fits: ExportFormat[] } | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const menuId = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const offered = EXPORT_FORMATS.filter(f => formats.includes(f));

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!caps.exports.start || offered.length === 0) return null;

  const start = async (format: ExportFormat) => {
    setBusy(format);
    setError(null);
    try {
      const job = await exportsService.start(setup.reportKey, {
        format,
        params: exportParams(setup),
        ...(setup.columns?.length ? { columns: setup.columns } : {}),
        ...(setup.sortBy ? { sortBy: setup.sortBy, sortDir: setup.sortDir ?? 'ASC' } : {}),
        ...(unmasked && caps.exports.unmasked ? { unmasked: true } : {}),
        ...(setup.savedReportId ? { savedReportId: setup.savedReportId } : {}),
      });
      setJobId(job.jobId);
      setOpen(false);
    } catch (e) {
      setError({ text: reportsError(e), fits: fittingFormats(e, offered).filter(f => f !== format) });
      setOpen(true);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div ref={wrap} className="relative inline-block">
      <Button
        variant="glass"
        size="sm"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen(o => !o)}
      >
        Export
      </Button>
      {open && (
        <div
          id={menuId}
          role="group"
          aria-label="Export"
          className="fixed inset-x-3 bottom-3 z-50 rounded-[18px] bg-white p-3 shadow-[0_12px_40px_rgba(14,37,51,0.22)] sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[300px]"
        >
          <p className="mb-2 px-1 text-[13px] font-semibold text-muted">Download as</p>
          <div className="grid grid-cols-3 gap-2">
            {offered.map(f => (
              <Button
                key={f}
                size="sm"
                variant="primary"
                loading={busy === f}
                disabled={busy !== null && busy !== f}
                onClick={() => start(f)}
              >
                {FORMAT_LABEL[f]}
              </Button>
            ))}
          </div>
          {caps.exports.unmasked && (
            <div className="mt-3 flex items-start justify-between gap-3 rounded-[12px] bg-[rgba(20,35,44,0.05)] px-3 py-2">
              <div>
                <p className="text-[13.5px] font-semibold">Show phone numbers</p>
                <p className="text-[12px] text-muted">
                  {unmasked
                    ? 'You may be asked to sign in again.'
                    : 'Phones and emails are masked in the file.'}
                </p>
              </div>
              <Switch checked={unmasked} onChange={setUnmasked} label="Show phone numbers" />
            </div>
          )}
          {error && (
            <div
              role="alert"
              className="mt-3 rounded-[12px] bg-[#f6dcda] px-3 py-2 text-[13px] text-[#8a1d17]"
            >
              <p>{error.text}</p>
              {error.fits.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {error.fits.map(f => (
                    <Button key={f} size="xs" variant="glass" onClick={() => start(f)}>
                      Export as {FORMAT_LABEL[f]}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          )}
          <p className="mt-2 px-1 text-[12px] text-muted">
            Uses the filters, columns and sort on screen. Files are kept for 7 days.
          </p>
        </div>
      )}
      <ExportProgress jobId={jobId} onClose={() => setJobId(null)} />
    </div>
  );
}
