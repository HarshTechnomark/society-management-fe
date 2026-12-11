'use client';
import { useEffect, useState } from 'react';
import { NeedsInternet } from '@/components/resident/states/States';
import { errorText } from '@/components/resident/states/errorKey';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { useT, type UiLocale } from '@/lib/i18n';
import { useOnline } from '@/lib/resident/online';
import { residentService } from '@/services/resident.service';
import type { DataExport } from '@/types/resident';

/** Refresh interval while the export is being built (no socket client yet for `resident.export.updated`). */
export const EXPORT_POLL_MS = 10_000;

const dateText = (iso: string, locale: UiLocale) =>
  new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));

/** "472 KB" / "1.2 MB". */
export function sizeText(bytes: number | null): string | null {
  if (bytes === null) return null;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** True when a new request is allowed now (spec 6.1 guards, the 24 hour rule read from `canRequestAfter`). */
export function canRequest(x: DataExport, now = Date.now()): boolean {
  if (x.status === 'QUEUED' || x.status === 'RUNNING') return false;
  return !x.canRequestAfter || new Date(x.canRequestAfter).getTime() <= now;
}

/**
 * Download my data (spec 25 sections 6.1, 8.8 to 8.10, US-25-8): status line, Request (confirm, then step-up through the
 * API client and one Idempotency-Key), Download while READY (a 5-minute link), expiry date. Works for a closed or
 * suspended society (user-level routes).
 */
export function DataExportCard() {
  const { t, locale } = useT();
  const toast = useToast();
  const online = useOnline();
  const load = useLoad(() => residentService.dataExport(), 'data-export');
  const [x, setX] = useState<DataExport | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState<'request' | 'download' | null>(null);
  const [error, setError] = useState<unknown>(null);
  const cur = x ?? load.data;
  const building = cur?.status === 'QUEUED' || cur?.status === 'RUNNING';

  const { reload } = load;
  useEffect(() => {
    if (!building || !online) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      setX(null);
      reload();
    }, EXPORT_POLL_MS);
    return () => window.clearInterval(id);
  }, [building, online, reload]);

  const request = async () => {
    setBusy('request');
    setError(null);
    try {
      const r = await residentService.requestDataExport();
      setX({ ...r, status: r.status === 'NONE' ? 'QUEUED' : r.status });
      setConfirm(false);
      toast.show(t('profile.export.requested'));
    } catch (e) {
      setError(e);
      setConfirm(false);
    } finally {
      setBusy(null);
    }
  };

  const download = async () => {
    setBusy('download');
    setError(null);
    try {
      const d = await residentService.dataExportDownloadUrl();
      window.open(d.url, '_self');
    } catch (e) {
      setError(e);
      setX(null);
      reload();
    } finally {
      setBusy(null);
    }
  };

  let line = '';
  if (cur) {
    if (cur.status === 'NONE') line = t('profile.export.none');
    else if (building) line = t('profile.export.building');
    else if (cur.status === 'READY')
      line = cur.expiresAt
        ? t('profile.export.ready', { date: dateText(cur.expiresAt, locale) })
        : t('profile.export.readyNoDate');
    else if (cur.status === 'FAILED') line = t('profile.export.failed');
    else line = t('profile.export.expired');
  }
  const size = cur?.status === 'READY' ? sizeText(cur.sizeBytes) : null;
  const waitUntil =
    cur && !building && cur.canRequestAfter && !canRequest(cur)
      ? dateText(cur.canRequestAfter, locale)
      : null;

  return (
    <section className="glass p-4 sm:p-5" aria-labelledby="export-title" data-testid="data-export">
      <h2 id="export-title" className="text-[17px] font-bold">
        {t('profile.export.title')}
      </h2>
      <p className="text-[13.5px] text-muted">{t('profile.export.lead')}</p>
      {load.loading && !cur ? (
        <div className="skeleton mt-3 h-10" role="status" aria-label={t('states.loading')} />
      ) : !cur ? (
        <div className="mt-3 flex items-center gap-2">
          <p className="flex-1 text-[14px]">{errorText(load.error)}</p>
          <Button size="sm" variant="glass" onClick={reload}>
            {t('states.retry')}
          </Button>
        </div>
      ) : (
        <>
          <p className="mt-3 text-[14.5px] font-semibold" role="status" data-testid="export-status">
            {line}
            {size ? ` · ${size}` : ''}
          </p>
          {waitUntil && (
            <p className="text-[13px] text-muted">{t('profile.export.wait', { date: waitUntil })}</p>
          )}
          {error != null && (
            <Alert tone="bad" className="mt-3">
              {errorText(error)}
            </Alert>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {cur.status === 'READY' && (
              <Button
                size="sm"
                loading={busy === 'download'}
                disabled={!online || busy !== null}
                onClick={() => void download()}
              >
                {t('profile.export.download')}
              </Button>
            )}
            {!building && (
              <Button
                size="sm"
                variant={cur.status === 'READY' ? 'glass' : 'primary'}
                disabled={!online || busy !== null || !canRequest(cur)}
                onClick={() => setConfirm(true)}
              >
                {t('profile.export.request')}
              </Button>
            )}
            {!online && <NeedsInternet />}
          </div>
        </>
      )}
      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t('profile.export.confirmTitle')}
        description={t('profile.export.confirmText')}
        footer={
          <>
            <Button variant="glass" onClick={() => setConfirm(false)}>
              {t('profile.export.cancel')}
            </Button>
            <Button loading={busy === 'request'} disabled={!online} onClick={() => void request()}>
              {t('profile.export.request')}
            </Button>
          </>
        }
      >
        <p className="text-[14px]">{t('profile.export.stepUp')}</p>
      </Modal>
    </section>
  );
}
