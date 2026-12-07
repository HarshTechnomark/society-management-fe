'use client';
import { useState } from 'react';
import { FlatPicker } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { certificateRequestsService } from '@/services/documents.certificates';
import {
  BULK_CERTIFICATE_TYPES,
  type BulkCertificateResult,
  type BulkCertificateType,
} from '@/types/documents';
import { CERTIFICATE_TYPE_LABEL, DOCUMENTS_ERROR_TEXT, documentsError } from '../format';

const MAX_UNITS = 200;

/**
 * Bulk certificates (BR-23-31, Premium `documents.bulk_certificate_generation`): one type among NO_DUES,
 * MEMBERSHIP and ADDRESS_PROOF for 1-200 flats. Each flat is its own transaction, so the answer lists what was
 * created and why the others failed; the approvals land in module 14's inbox (bulk approve there).
 */
export function BulkCertificatesDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [type, setType] = useState<BulkCertificateType>('NO_DUES');
  const [units, setUnits] = useState<{ id: number; label: string }[]>([]);
  const [purpose, setPurpose] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BulkCertificateResult | null>(null);
  const labelOf = (id: number) => units.find(u => u.id === id)?.label ?? `Flat ${id}`;

  const submit = async () => {
    setError(null);
    if (units.length === 0) return setError('Add at least one flat.');
    if (purpose.trim().length > 300) return setError('Purpose: use at most 300 characters.');
    setBusy(true);
    try {
      const r = await certificateRequestsService.bulk({
        certificateType: type,
        unitIds: units.map(u => u.id),
        ...(purpose.trim() ? { purposeText: purpose.trim() } : {}),
      });
      setResult(r);
      onDone();
    } catch (e) {
      setError(documentsError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title="Bulk certificates"
      description="Raise the same certificate for many flats. Each one goes through dues, fee and approval on its own."
      footer={
        result ? (
          <Button onClick={onClose}>Done</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button loading={busy} onClick={() => void submit()}>
              Raise {units.length || ''} request{units.length === 1 ? '' : 's'}
            </Button>
          </>
        )
      }
    >
      {result ? (
        <div aria-live="polite">
          <p className="mb-3 text-[15px] font-semibold">
            {result.created.length} raised, {result.failed.length} not raised.
          </p>
          {result.failed.length > 0 && (
            <ul aria-label="Not raised" className="space-y-1.5">
              {result.failed.map(f => (
                <li key={f.unitId} className="rounded-[12px] bg-white/60 px-3 py-2 text-[14px]">
                  <span className="font-semibold">{labelOf(f.unitId)}</span>:{' '}
                  {DOCUMENTS_ERROR_TEXT[f.code] ?? f.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <>
          {error && <Alert tone="bad">{error}</Alert>}
          <Select
            label="Certificate"
            value={type}
            onChange={e => setType(e.target.value as BulkCertificateType)}
            options={BULK_CERTIFICATE_TYPES.map(t => ({ value: t, label: CERTIFICATE_TYPE_LABEL[t] }))}
          />
          <FlatPicker
            value={null}
            onChange={(id, label) => {
              if (!id || units.some(u => u.id === id) || units.length >= MAX_UNITS) return;
              setUnits(u => [...u, { id, label }]);
            }}
          />
          <div className="mb-4">
            <p className="mb-1.5 text-[13px] font-semibold">
              Flats ({units.length} of at most {MAX_UNITS})
            </p>
            {units.length === 0 ? (
              <p className="text-[13.5px] text-muted">No flat added yet.</p>
            ) : (
              <ul aria-label="Chosen flats" className="flex flex-wrap gap-1.5">
                {units.map(u => (
                  <li key={u.id}>
                    <button
                      type="button"
                      aria-label={`Remove ${u.label}`}
                      className="rounded-full bg-white/70 px-3 py-1 text-[13px] font-semibold hover:bg-white"
                      onClick={() => setUnits(list => list.filter(x => x.id !== u.id))}
                    >
                      {u.label} ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <Textarea
            label="Purpose (optional)"
            rows={2}
            maxLength={300}
            value={purpose}
            onChange={e => setPurpose(e.target.value)}
          />
        </>
      )}
    </Modal>
  );
}
