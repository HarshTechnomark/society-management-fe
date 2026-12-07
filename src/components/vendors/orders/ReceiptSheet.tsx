'use client';
import { useState } from 'react';
import { FileField } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Textarea } from '@/components/ui/Textarea';
import { todayIST } from '@/lib/indiaDate';
import { purchaseOrdersService as svc } from '@/services/vendors.purchaseOrders';
import type { PurchaseOrderDetail, ReceiptResult } from '@/types/vendors';
import {
  MEDIA_MAX_BYTES,
  UOM_LABEL,
  VENDORS_ERROR_TEXT,
  WORK_PHOTO_ACCEPT,
  isStale,
  milliText,
  toMilli,
  vendorsError,
} from '../format';
import { milliInput } from './procurement';

/**
 * S6 "Record receipt" sheet (8.3.6, BR-21-29): the new cumulative received quantity of every line (0 … ordered),
 * received date (≤ today, ≥ order date), a reason when a line goes down, photos (`WORK_PHOTO`, up to 10, the camera
 * on phones; at least one for service and works orders when anything goes up) and a note.
 */
export function ReceiptSheet({
  po,
  onClose,
  onDone,
  onStale,
}: {
  po: PurchaseOrderDetail;
  onClose: () => void;
  onDone: (r: ReceiptResult) => void;
  onStale: () => void;
}) {
  const today = todayIST();
  const lines = po.lines.filter(l => l.id != null);
  const [qty, setQty] = useState<Record<number, string>>(() =>
    Object.fromEntries(lines.map(l => [l.id!, milliInput(l.receivedQtyMilli)])),
  );
  const [receivedOn, setReceivedOn] = useState(today);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [fileIds, setFileIds] = useState<number[]>([]);
  const [uploadKey, setUploadKey] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const parsed = lines.map(l => ({ line: l, milli: toMilli(qty[l.id!] ?? '') }));
  const decreases = parsed.some(p => p.milli != null && p.milli < p.line.receivedQtyMilli);
  const increases = parsed.some(p => p.milli != null && p.milli > p.line.receivedQtyMilli);
  const needsPhoto = po.orderType !== 'GOODS' && increases;

  const save = async () => {
    const e: Record<string, string> = {};
    parsed.forEach(({ line, milli }) => {
      if (milli == null) e[`line-${line.id}`] = 'Enter a quantity.';
      else if (milli > line.quantityMilli) e[`line-${line.id}`] = VENDORS_ERROR_TEXT.RECEIPT_EXCEEDS_ORDER!;
    });
    if (!receivedOn || receivedOn > today) e.receivedOn = 'The date cannot be in the future.';
    else if (po.orderDate && receivedOn < po.orderDate)
      e.receivedOn = 'The date cannot be before the order date.';
    if (decreases && (reason.trim().length < 10 || reason.trim().length > 500))
      e.reason = 'A quantity went down. Give a reason of 10 to 500 characters.';
    if (needsPhoto && fileIds.length === 0) e.files = VENDORS_ERROR_TEXT.COMPLETION_EVIDENCE_REQUIRED!;
    if (!increases && !decreases) e.form = 'Change at least one quantity.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    setError(null);
    try {
      const r = await svc.receive(po.id, {
        receivedOn,
        lines: parsed.map(p => ({ lineId: p.line.id!, receivedQtyMilli: p.milli! })),
        ...(decreases ? { reason: reason.trim() } : {}),
        ...(fileIds.length ? { fileIds } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
        version: po.version,
      });
      onDone(r);
    } catch (err) {
      if (isStale(err)) onStale();
      else setError(vendorsError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title="Record receipt"
      description="Enter the total received so far for each line, not just this delivery."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} disabled={uploading} onClick={save}>
            Save receipt
          </Button>
        </>
      }
    >
      {(error || errors.form) && (
        <div className="mb-3">
          <Alert tone="bad">{error ?? errors.form}</Alert>
        </div>
      )}
      <Input
        label="Received on"
        type="date"
        required
        max={today}
        min={po.orderDate ?? undefined}
        value={receivedOn}
        error={errors.receivedOn}
        onChange={e => setReceivedOn(e.target.value)}
      />
      {lines.map(l => (
        <div key={l.id} className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <Input
              label={`Received: ${l.description}`}
              inputMode="decimal"
              value={qty[l.id!] ?? ''}
              error={errors[`line-${l.id}`]}
              onChange={e => setQty(q => ({ ...q, [l.id!]: e.target.value }))}
              hint={`Ordered ${milliText(l.quantityMilli)} ${UOM_LABEL[l.uom]}; received so far ${milliText(l.receivedQtyMilli)}.`}
            />
          </div>
          <div className="pb-4">
            <Button
              size="xs"
              variant="glass"
              aria-label={`All of ${l.description}`}
              onClick={() => setQty(q => ({ ...q, [l.id!]: milliInput(l.quantityMilli) }))}
            >
              All
            </Button>
          </div>
        </div>
      ))}
      {decreases && (
        <Textarea
          label="Reason for lowering"
          required
          value={reason}
          maxLength={500}
          error={errors.reason}
          onChange={e => setReason(e.target.value)}
        />
      )}
      <FileField
        key={uploadKey}
        label={needsPhoto ? 'Photo or file (needed)' : 'Photo or file'}
        purpose="WORK_PHOTO"
        accept={WORK_PHOTO_ACCEPT}
        maxBytes={MEDIA_MAX_BYTES}
        camera
        onBusyChange={setUploading}
        onChange={id => {
          if (id && fileIds.length < 10) {
            setFileIds(f => [...f, id]);
            setUploadKey(k => k + 1);
          }
        }}
        hint={`${fileIds.length} attached (up to 10).`}
      />
      {errors.files && (
        <p role="alert" className="-mt-2 mb-3 text-[12.5px] font-medium text-bad">
          {errors.files}
        </p>
      )}
      <Input label="Note" value={note} maxLength={500} onChange={e => setNote(e.target.value)} />
    </Modal>
  );
}
