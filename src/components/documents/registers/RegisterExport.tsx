'use client';
import { useRef, useState } from 'react';
import { FormDialog } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { todayIST } from '@/lib/indiaDate';
import { registerExportsService } from '@/services/documents.registers';
import { EXPORT_FORMATS, REGISTER_KINDS, type ExportFormat, type RegisterKind } from '@/types/documents';
import { JOB_STATUS_CHIP, REGISTER_LABEL, documentsError, fieldErrorsOf } from '../format';
import { useRegisterExport } from '../hooks';
import { whenText } from './regShared';

/**
 * Start a register export (8.6 `POST /registers/exports`, Idem, step-up through the API client, 10 an hour per
 * user). The file holds no mobile numbers or e-mails (BR-23-45). `asOn` applies to the register of members.
 */
export function ExportRegisterDialog({
  asOn: initialAsOn,
  onClose,
  onStarted,
}: {
  asOn?: string;
  onClose: () => void;
  onStarted: (exportId: number) => void;
}) {
  const today = todayIST();
  const [register, setRegister] = useState<RegisterKind>('MEMBERS');
  const [format, setFormat] = useState<ExportFormat>('CSV');
  const [asOn, setAsOn] = useState(initialAsOn ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const started = useRef(0);
  return (
    <FormDialog
      title="Export a register"
      description="The file is prepared in the background; it has no mobile numbers or e-mail addresses."
      submitLabel="Export"
      onClose={onClose}
      onDone={() => onStarted(started.current)}
      onSubmit={async () => {
        if (asOn && asOn > today) {
          setErrors({ asOn: 'The date cannot be in the future.' });
          return { error: '' };
        }
        setErrors({});
        try {
          const r = await registerExportsService.start({
            register,
            format,
            ...(asOn ? { asOn } : {}),
          });
          started.current = r.id;
          return { message: 'Export started. It shows here when ready.' };
        } catch (e) {
          setErrors(fieldErrorsOf(e));
          return { error: documentsError(e) };
        }
      }}
    >
      <Select
        label="Register"
        value={register}
        onChange={e => setRegister(e.target.value as RegisterKind)}
        options={REGISTER_KINDS.map(k => ({ value: k, label: REGISTER_LABEL[k] }))}
      />
      <Select
        label="Format"
        value={format}
        onChange={e => setFormat(e.target.value as ExportFormat)}
        options={EXPORT_FORMATS.map(f => ({ value: f, label: f }))}
      />
      <Input
        label="As on"
        type="date"
        max={today}
        hint="Blank means today."
        value={asOn}
        error={errors.asOn}
        onChange={e => setAsOn(e.target.value)}
      />
      <p className="text-[12.5px] text-muted">You will be asked to confirm it is you.</p>
    </FormDialog>
  );
}

/**
 * Status of one export (no list route exists: the screen keeps the id in `?export=<id>`, also the deep link of
 * `registers.export_ready`). Polls while QUEUED or RUNNING; the download link appears when READY.
 */
export function ExportStatus({ exportId, onDismiss }: { exportId: number; onDismiss: () => void }) {
  const load = useRegisterExport(exportId);
  const x = load.data;
  return (
    <section className="glass mb-4 p-4" aria-label="Register export" data-testid="export-status">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">
            {x ? `${REGISTER_LABEL[x.register]} · ${x.format}` : 'Register export'}
            {x?.asOn && <span className="font-normal text-muted"> · as on {x.asOn}</span>}
          </p>
          {x && <p className="text-[12.5px] text-muted">Asked {whenText(x.createdAt)}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {x && <Chip tone={JOB_STATUS_CHIP[x.status][1]}>{JOB_STATUS_CHIP[x.status][0]}</Chip>}
          {x?.status === 'READY' && x.url && (
            <a
              href={x.url}
              target="_blank"
              rel="noopener"
              className="inline-flex h-9 items-center rounded-full bg-navy px-4 text-[13.5px] font-semibold text-[#FDF8EE]"
            >
              Download
            </a>
          )}
          <Button size="sm" variant="ghost" onClick={onDismiss}>
            Close
          </Button>
        </div>
      </div>
      {load.error != null && (
        <div className="mt-2">
          <Alert tone="bad">{documentsError(load.error)}</Alert>
        </div>
      )}
      {x?.status === 'FAILED' && (
        <div className="mt-2">
          <Alert tone="bad">The export failed{x.errorCode ? ` (${x.errorCode})` : ''}. Start it again.</Alert>
        </div>
      )}
      {x?.status === 'READY' && x.expiresAt && (
        <p className="mt-1 text-[12.5px] text-muted">The link works until {whenText(x.expiresAt)}.</p>
      )}
    </section>
  );
}
