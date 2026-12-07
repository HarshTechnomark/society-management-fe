'use client';
import { useEffect, useRef, useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { ApiError } from '@/lib/apiClient';
import { assetsService } from '@/services/vendors.assets';
import type { AssetDetail, AssetStatus, AssetStatusResult, QrLayout } from '@/types/vendors';
import { ASSET_STATUS_CHIP, isStale, vendorsError } from '../format';
import { rupeesText, useSubmit } from './partC';

/** 6.6 transitions from each status (BREAKDOWN only with `assets.breakdown_and_downtime`). */
export const ASSET_NEXT: Record<AssetStatus, AssetStatus[]> = {
  ACTIVE: ['UNDER_MAINTENANCE', 'STANDBY', 'BREAKDOWN', 'RETIRED'],
  STANDBY: ['ACTIVE', 'UNDER_MAINTENANCE', 'BREAKDOWN', 'RETIRED'],
  UNDER_MAINTENANCE: ['ACTIVE', 'BREAKDOWN', 'RETIRED'],
  BREAKDOWN: ['ACTIVE', 'RETIRED'],
  RETIRED: ['DISPOSED'],
  DISPOSED: [],
};
export const assetTargets = (from: AssetStatus, breakdown: boolean) =>
  ASSET_NEXT[from].filter(s => s !== 'BREAKDOWN' || breakdown);

const VERB: Partial<Record<AssetStatus, string>> = {
  ACTIVE: 'Back in service',
  UNDER_MAINTENANCE: 'Under maintenance',
  STANDBY: 'Standby',
  BREAKDOWN: 'Report breakdown',
  RETIRED: 'Retire',
  DISPOSED: 'Dispose',
};

/** S9 "Change status" (8.5.3, 6.6, BR-21-47, 48). */
export function AssetStatusDialog({
  asset,
  breakdown,
  onClose,
  onDone,
  onStale,
}: {
  asset: AssetDetail;
  breakdown: boolean;
  onClose: () => void;
  onDone: (r: AssetStatusResult) => void;
  onStale: () => void;
}) {
  const targets = assetTargets(asset.status, breakdown);
  const [to, setTo] = useState<AssetStatus | ''>(targets[0] ?? '');
  const [reason, setReason] = useState('');
  const [value, setValue] = useState('');
  const [local, setLocal] = useState<Record<string, string>>({});
  const s = useSubmit();
  const final = to === 'RETIRED' || to === 'DISPOSED';

  const submit = async () => {
    const e: Record<string, string> = {};
    const r = reason.trim();
    if (!to) e.status = 'Pick the new status.';
    if (final && (r.length < 10 || r.length > 500)) e.reason = 'Enter 10 to 500 characters.';
    if (!final && r.length > 500) e.reason = 'Use at most 500 characters.';
    const paise = rupeesText(value);
    if (to === 'DISPOSED' && (paise == null || Number.isNaN(paise)))
      e.disposalValuePaise = 'Enter the amount received (0 when none).';
    setLocal(e);
    if (Object.keys(e).length || !to) return;
    await s
      .run(async () => {
        const res = await assetsService.setStatus(asset.id, {
          status: to,
          ...(r ? { reason: r } : {}),
          ...(to === 'DISPOSED' ? { disposalValuePaise: paise as number } : {}),
          version: asset.version,
        });
        onDone(res);
      })
      .catch(x => isStale(x) && onStale());
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Change status of ${asset.assetCode}`}
      description={`Now: ${ASSET_STATUS_CHIP[asset.status][0]}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={final ? 'danger' : 'primary'}
            loading={s.busy}
            disabled={!to}
            onClick={() => void submit()}
          >
            {to ? (VERB[to] ?? 'Save') : 'Save'}
          </Button>
        </>
      }
    >
      {s.error && (
        <div className="mb-3">
          <Alert tone="bad">{s.error}</Alert>
        </div>
      )}
      {targets.length === 0 ? (
        <Alert tone="info">A disposed asset cannot change status.</Alert>
      ) : (
        <>
          <Select
            label="New status"
            value={to}
            error={local.status}
            onChange={e => setTo(e.target.value as AssetStatus)}
            options={targets.map(x => ({ value: x, label: ASSET_STATUS_CHIP[x][0] }))}
          />
          <Textarea
            label={final ? 'Reason' : 'Note (optional)'}
            required={final}
            maxLength={500}
            value={reason}
            error={local.reason ?? s.fields.reason}
            onChange={e => setReason(e.target.value)}
          />
          {to === 'DISPOSED' && (
            <Input
              label="Disposal value (₹)"
              inputMode="decimal"
              required
              value={value}
              error={local.disposalValuePaise ?? s.fields.disposalValuePaise}
              onChange={e => setValue(e.target.value)}
            />
          )}
          {to === 'RETIRED' && (
            <Alert tone="warn">
              Its schedules are archived and no new work orders can be raised. The statutory reminder is
              closed.
            </Alert>
          )}
          {to === 'BREAKDOWN' && (
            <Alert tone="info">Downtime is counted from now until the asset is back in service.</Alert>
          )}
        </>
      )}
    </Modal>
  );
}

/** Polling of the QR sheet link after the `202`: every 3 s for up to a minute (tests shorten it). */
export const qrSheetRetry = { ms: 3000, tries: 20 };
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

type QrPhase =
  | { step: 'pick' }
  | { step: 'preparing'; count: number }
  | { step: 'ready'; count: number; url: string }
  | { step: 'later'; count: number; error?: string };

/**
 * S8 "Print QR tags" (8.5.4): 1–200 assets on A4 sheets of 24 or 8. After the `202` the window waits for the PDF
 * (`GET /assets/qr-tags/:jobId/pdf-url`, retried while `409 PDF_NOT_READY`) and offers the download; when it takes
 * longer the bell (`vendors.qr_sheet_ready`) announces it. `onDone` runs when the window closes after the request.
 */
export function QrTagsDialog({
  assetIds,
  onClose,
  onDone,
}: {
  assetIds: number[];
  onClose: () => void;
  onDone: (downloaded: boolean) => void;
}) {
  const [layout, setLayout] = useState<QrLayout>('A4_24');
  const [phase, setPhase] = useState<QrPhase>({ step: 'pick' });
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const s = useSubmit();
  const tooMany = assetIds.length > 200;

  const poll = async (jobId: string, count: number) => {
    for (let i = 0; i < qrSheetRetry.tries; i++) {
      if (!live.current) return;
      try {
        const { url } = await assetsService.qrSheetUrl(jobId);
        if (live.current) setPhase({ step: 'ready', count, url });
        return;
      } catch (e) {
        if (!(e instanceof ApiError && e.code === 'PDF_NOT_READY')) {
          if (live.current) setPhase({ step: 'later', count, error: vendorsError(e) });
          return;
        }
      }
      await wait(qrSheetRetry.ms);
    }
    if (live.current) setPhase({ step: 'later', count });
  };

  if (phase.step !== 'pick') {
    const tags = `${phase.count} asset${phase.count === 1 ? '' : 's'}`;
    return (
      <Modal
        open
        onClose={() => onDone(phase.step === 'ready')}
        title="Print QR tags"
        description={`QR sheet for ${tags}`}
        footer={
          <Button variant="ghost" onClick={() => onDone(phase.step === 'ready')}>
            Close
          </Button>
        }
      >
        {phase.step === 'preparing' && (
          <p aria-busy="true" className="text-[14px]">
            Preparing the PDF. This takes a few seconds.
          </p>
        )}
        {phase.step === 'ready' && (
          <div className="grid gap-3">
            <p className="text-[14px]">The QR sheet is ready. The link works for 15 minutes.</p>
            <a href={phase.url} target="_blank" rel="noreferrer" className={buttonClasses('primary', 'sm')}>
              Download the QR sheet
            </a>
          </div>
        )}
        {phase.step === 'later' &&
          (phase.error ? (
            <Alert tone="bad">{phase.error}</Alert>
          ) : (
            <p className="text-[14px]">
              The PDF is still being prepared. We notify you when it is ready; open Print QR tags again later
              if you need another copy.
            </p>
          ))}
      </Modal>
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Print QR tags"
      description={`${assetIds.length} asset${assetIds.length === 1 ? '' : 's'} selected`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={s.busy}
            disabled={tooMany || assetIds.length === 0}
            onClick={() =>
              void s
                .run(async () => {
                  const { jobId } = await assetsService.qrTags({ assetIds, layout });
                  const count = assetIds.length;
                  if (!jobId) {
                    setPhase({ step: 'later', count });
                    return;
                  }
                  setPhase({ step: 'preparing', count });
                  void poll(jobId, count);
                })
                .catch(() => undefined)
            }
          >
            Prepare PDF
          </Button>
        </>
      }
    >
      {s.error && (
        <div className="mb-3">
          <Alert tone="bad">{s.error}</Alert>
        </div>
      )}
      {tooMany && (
        <div className="mb-3">
          <Alert tone="warn">Pick at most 200 assets at a time.</Alert>
        </div>
      )}
      <Select
        label="Sheet layout"
        value={layout}
        onChange={e => setLayout(e.target.value as QrLayout)}
        options={[
          { value: 'A4_24', label: 'A4, 24 small tags' },
          { value: 'A4_8', label: 'A4, 8 large tags' },
        ]}
      />
      <p className="text-[13px] text-muted">
        We prepare the PDF and offer the download here; you are also notified when it is ready.
      </p>
    </Modal>
  );
}
