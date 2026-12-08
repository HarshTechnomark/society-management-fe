'use client';
import { useState } from 'react';
import { useToast } from '@/components/ui/Toast';
import { exportsService } from '@/services/reports.exports';
import { isPermissionError, reportsError } from '../format';
import { NO_LONGER_TEXT, openDownload } from './exportParts';

/**
 * Download (a fresh 5-minute URL each time, audited by the API) and Cancel (QUEUED only) of one export job.
 * `onChange` runs after a cancel or an expired download so the caller reloads the job.
 */
export function useExportActions(onChange?: () => void) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      // A download refused with 403: the export (or scheduled delivery) is no longer open to this person.
      const text = key.startsWith('download:') && isPermissionError(e) ? NO_LONGER_TEXT : reportsError(e);
      setError(text);
      toast.show(text, 'error');
      onChange?.();
    } finally {
      setBusy(null);
    }
  };

  return {
    busy,
    error,
    download: (jobId: string) =>
      run(`download:${jobId}`, async () => {
        const { url } = await exportsService.downloadUrl(jobId);
        openDownload(url);
      }),
    cancel: (jobId: string) =>
      run(`cancel:${jobId}`, async () => {
        await exportsService.cancel(jobId);
        toast.show('Export cancelled');
        onChange?.();
      }),
  };
}
