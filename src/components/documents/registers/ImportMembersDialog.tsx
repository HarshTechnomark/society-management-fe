'use client';
import { useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { ApiError } from '@/lib/apiClient';
import { memberRegisterService } from '@/services/documents.registers';
import type { ImportRowError, MemberImportRow } from '@/types/documents';
import { documentsError, fieldLabel } from '../format';
import { Table, td, tr } from '@/components/visitors/common';

/** BR-23-35: 1 to 200 rows a call. */
export const IMPORT_MAX_ROWS = 200;
const NUMERIC = new Set([
  'unitId',
  'residentId',
  'registerNo',
  'entranceFeePaise',
  'sharesHeld',
  'shareNoFrom',
  'shareNoTo',
  'amountPaidPaise',
]);
export const IMPORT_COLUMNS =
  'unitLabel,residentName,memberClass,admissionDate,registerNo,fatherOrSpouseName,occupation,sharesHeld,shareNoFrom,shareNoTo,amountPaidPaise';

/** Splits CSV text into rows of cells (double quotes, `""` escapes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter(r => r.some(v => v.trim() !== ''));
}

/**
 * CSV with a header row → 8.6 import rows. Column names are the body keys (`unitLabel` or `unitId`,
 * `residentName` or `residentId`, `memberClass`, `admissionDate`, `registerNo`, … as admission); blank cells are
 * left out, numeric columns become numbers (the server reports anything else per row).
 */
export function importRows(text: string): { rows: MemberImportRow[]; error: string | null } {
  const [head, ...body] = parseCsv(text.trim());
  if (!head) return { rows: [], error: 'Paste the rows with a header line first.' };
  const keys = head.map(h => h.trim());
  if (!keys.includes('memberClass') || !keys.includes('admissionDate'))
    return { rows: [], error: 'The header needs at least memberClass and admissionDate.' };
  if (body.length === 0) return { rows: [], error: 'Add at least one row under the header.' };
  if (body.length > IMPORT_MAX_ROWS)
    return { rows: [], error: `Import at most ${IMPORT_MAX_ROWS} rows at a time.` };
  const rows = body.map(cells => {
    const r: Record<string, unknown> = {};
    keys.forEach((k, i) => {
      const v = (cells[i] ?? '').trim();
      if (!k || v === '') return;
      r[k] = NUMERIC.has(k) && /^-?\d+$/.test(v) ? Number(v) : k === 'memberClass' ? v.toUpperCase() : v;
    });
    return r as MemberImportRow;
  });
  return { rows, error: null };
}

/** Row errors of a dry run or of `422 IMPORT_INVALID` (`errors[]` with `row`, `field`, `code`, `message`). */
function rowErrorsOf(e: unknown): ImportRowError[] {
  if (!(e instanceof ApiError) || !e.errors) return [];
  return e.errors.map(x => {
    const o = x as { row?: unknown; field?: string; code?: unknown; message: string };
    return { row: Number(o.row ?? 0), field: o.field ?? '', code: String(o.code ?? ''), message: o.message };
  });
}

type Check = { valid: number; invalid: number; errors: ImportRowError[]; text: string };

/**
 * Registers › Members › Import (BR-23-35, step-up through the API client): paste or pick a CSV, "Check rows" runs
 * the dry run and lists the errors per row; "Import" runs the real, all-or-nothing call once every row is valid.
 */
export function ImportMembersDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [check, setCheck] = useState<Check | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'check' | 'import' | null>(null);
  const ready = !!check && check.invalid === 0 && check.valid > 0 && check.text === text;

  const dryRun = async () => {
    const parsed = importRows(text);
    setError(parsed.error);
    setCheck(null);
    if (parsed.error) return;
    setBusy('check');
    try {
      const r = await memberRegisterService.import({ dryRun: true, rows: parsed.rows });
      if (r.dryRun) setCheck({ valid: r.valid, invalid: r.invalid, errors: r.errors, text });
    } catch (e) {
      setError(documentsError(e));
    } finally {
      setBusy(null);
    }
  };
  const run = async () => {
    const parsed = importRows(text);
    if (parsed.error) return setError(parsed.error);
    setBusy('import');
    setError(null);
    try {
      const r = await memberRegisterService.import({ dryRun: false, rows: parsed.rows });
      toast.show(r.dryRun ? 'Checked.' : `${r.imported} member${r.imported === 1 ? '' : 's'} imported.`);
      onDone();
    } catch (e) {
      const rows = rowErrorsOf(e);
      if (rows.length) setCheck({ valid: 0, invalid: rows.length, errors: rows, text });
      setError(documentsError(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title="Import members"
      description="Opening data for a society already running: up to 200 rows, checked first, then imported all together."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="glass" loading={busy === 'check'} disabled={!text.trim()} onClick={dryRun}>
            Check rows
          </Button>
          <Button loading={busy === 'import'} disabled={!ready} onClick={run}>
            {check && ready ? `Import ${check.valid} row${check.valid === 1 ? '' : 's'}` : 'Import'}
          </Button>
        </>
      }
    >
      {error && (
        <div className="mb-3">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      <div className="mb-3">
        <label className="mb-1.5 block text-[13px] font-semibold" htmlFor="import-csv-file">
          CSV file
        </label>
        <input
          id="import-csv-file"
          type="file"
          accept=".csv,text/csv"
          className="block w-full text-[14px]"
          onChange={async e => {
            const f = e.target.files?.[0];
            if (f) setText(await f.text());
          }}
        />
      </div>
      <Textarea
        label="Rows"
        rows={8}
        value={text}
        hint={`First line is the header, for example: ${IMPORT_COLUMNS}`}
        onChange={e => setText(e.target.value)}
      />
      {check && (
        <div data-testid="import-check">
          <Alert tone={check.invalid ? 'warn' : 'ok'}>
            {check.valid} valid, {check.invalid} with errors.
            {check.text !== text && ' The rows changed since the check: check them again.'}
          </Alert>
          {check.errors.length > 0 && (
            <div className="mt-3">
              <Table caption="Import errors" head={['Row', 'Field', 'Problem']}>
                {check.errors.map((x, i) => (
                  <tr key={i} className={tr}>
                    <td className={td}>{x.row}</td>
                    <td className={td}>{x.field ? fieldLabel(x.field) : '-'}</td>
                    <td className={td}>{x.message}</td>
                  </tr>
                ))}
              </Table>
            </div>
          )}
        </div>
      )}
      <p className="mt-3 text-[12.5px] text-muted">You will be asked to confirm it is you.</p>
    </Modal>
  );
}
