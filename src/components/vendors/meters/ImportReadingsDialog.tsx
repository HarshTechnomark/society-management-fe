'use client';
import { useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { ApiError } from '@/lib/apiClient';
import { fileUploadAvailable, uploadFile } from '@/lib/fileUpload';
import { readingsService } from '@/services/vendors.meters';
import type { ImportResult } from '@/types/vendors';
import { VENDORS_ERROR_TEXT, vendorsError } from '../format';
import { IMPORT_HEADER } from './meterRules';

/** `errors[]` of `422 IMPORT_INVALID`: `{ field: 'rows[N]', message, code, row }`, `row` 1-based without the header. */
export function importErrorsOf(e: unknown): ImportResult['errors'] {
  if (!(e instanceof ApiError) || e.code !== 'IMPORT_INVALID') return [];
  return (e.errors ?? [])
    .map(x => ({
      row: Number(x.row ?? /^rows\[(\d+)\]$/.exec(x.field ?? '')?.[1]),
      code: typeof x.code === 'string' ? x.code : 'VALIDATION_FAILED',
      message: x.message,
    }))
    .filter(x => Number.isFinite(x.row) && x.row > 0);
}
/** Row problem text: the API's own message for format and unknown-meter rows, else the module text. */
const rowProblem = (x: { code: string; message: string }) =>
  x.code === 'VALIDATION_FAILED' || x.code === 'METER_NOT_FOUND'
    ? x.message
    : (VENDORS_ERROR_TEXT[x.code] ?? x.message);

/**
 * S13 "Import CSV" (8.9.5, BR-21-70): upload (purpose `IMPORT_FILE`), dry run with the row error table, then save
 * all rows or none.
 */
export function ImportReadingsDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [fileId, setFileId] = useState<number | null>(null);
  const [check, setCheck] = useState<ImportResult | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<'check' | 'save' | null>(null);
  const can = fileUploadAvailable();

  const dryRun = async () => {
    if (!file) return setProblem('Choose a CSV file.');
    setBusy('check');
    setProblem(null);
    setCheck(null);
    try {
      const id = fileId ?? (await uploadFile(file, 'IMPORT_FILE')).fileId;
      setFileId(id);
      setCheck(await readingsService.import({ fileId: id, dryRun: true }));
    } catch (e) {
      setProblem(e instanceof ApiError ? vendorsError(e) : 'The file could not be uploaded. Try again.');
    } finally {
      setBusy(null);
    }
  };
  const save = async () => {
    if (fileId == null) return;
    setBusy('save');
    setProblem(null);
    try {
      const r = await readingsService.import({ fileId, dryRun: false });
      toast.show(`${r.saved} ${r.saved === 1 ? 'reading' : 'readings'} imported.`);
      onDone();
    } catch (e) {
      setProblem(vendorsError(e));
      // `422 IMPORT_INVALID`: rows broke between the check and the save; show them like the dry run does.
      const rows = importErrorsOf(e);
      if (rows.length)
        setCheck(c => ({
          rows: c?.rows ?? rows.length,
          valid: Math.max(0, (c?.rows ?? 0) - new Set(rows.map(r => r.row)).size),
          errors: rows,
          saved: 0,
        }));
    } finally {
      setBusy(null);
    }
  };
  const ready = check != null && check.errors.length === 0 && check.valid > 0;

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title="Import readings"
      description={`A CSV with the header ${IMPORT_HEADER}; up to 2,000 rows; values in the meter's unit with up to 3 decimals. Nothing is saved while any row has an error.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="glass" loading={busy === 'check'} disabled={!file} onClick={dryRun}>
            Check file
          </Button>
          <Button loading={busy === 'save'} disabled={!ready} onClick={save}>
            {check ? `Import ${check.valid} readings` : 'Import'}
          </Button>
        </>
      }
    >
      {problem && (
        <Alert tone="bad" className="mb-3">
          {problem}
        </Alert>
      )}
      <label className="mb-3 block text-[13px] font-semibold">
        CSV file
        <input
          type="file"
          accept=".csv,text/csv"
          disabled={!can}
          className="mt-1 block w-full text-[14px] font-normal"
          onChange={e => {
            setFile(e.target.files?.[0] ?? null);
            setFileId(null);
            setCheck(null);
            setProblem(null);
          }}
        />
      </label>
      {!can && <p className="text-[12.5px] text-muted">File upload is not available yet.</p>}
      {check && (
        <div aria-label="Check result">
          <p className="mb-2 text-[14px]">
            {check.rows} rows, {check.valid} ready
            {check.errors.length ? `, ${check.errors.length} with errors` : ''}.
          </p>
          {check.errors.length > 0 && (
            <table className="w-full text-left text-[13px]" aria-label="Row errors">
              <thead className="text-[12px] uppercase tracking-wide text-muted">
                <tr>
                  <th
                    className="py-1 pr-3"
                    title="Data rows are counted from 1; the header line is not counted."
                  >
                    Row
                  </th>
                  <th className="py-1">Problem</th>
                </tr>
              </thead>
              <tbody>
                {check.errors.map((x, i) => (
                  <tr key={`${x.row}-${i}`} className="border-t border-black/5">
                    <td className="py-1 pr-3">{x.row}</td>
                    <td className="py-1">{rowProblem(x)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </Modal>
  );
}
