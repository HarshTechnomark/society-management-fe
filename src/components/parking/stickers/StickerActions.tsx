'use client';
import { useState, type ReactNode } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { useFeature } from '@/hooks/useFeature';
import { todayIST } from '@/lib/indiaDate';
import { parkingVehiclesService as svc, type ReplaceReason, type Sticker } from '@/services/parking.vehicles';
import { PARKING_FEATURE, TAG_LABEL, dayText, parkingError } from '../vehicles/format';
import { TagInputs, tagBody, tagErrors, type TagFields } from './IssueStickerDialog';

export type StickerAction = 'RETURN' | 'LOST' | 'REVOKE' | 'REPLACE' | 'RENEW';
export const STICKER_ACTION_LABEL: Record<StickerAction, string> = {
  RETURN: 'Return',
  LOST: 'Lost',
  REVOKE: 'Revoke',
  REPLACE: 'Replace',
  RENEW: 'Renew',
};

/** The actions an ISSUED sticker allows (BR-19-39); renew needs the renewal plan key and a `validTo`. */
export function stickerActions(s: Sticker, renewalOn: boolean): StickerAction[] {
  if (s.status !== 'ISSUED') return [];
  const out: StickerAction[] = ['RETURN', 'LOST', 'REVOKE', 'REPLACE'];
  if (renewalOn && s.validTo) out.push('RENEW');
  return out;
}

/** Runs one call; shows the error in the dialog. */
function ActionModal({
  title,
  description,
  confirmLabel,
  danger,
  onClose,
  onConfirm,
  children,
}: {
  title: string;
  description?: string;
  confirmLabel: string;
  danger?: boolean;
  onClose: () => void;
  /** Returns an error text to stay open, or nothing. */
  onConfirm: () => Promise<string | void>;
  children?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                const e = await onConfirm();
                if (e) setError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {error && <Alert tone="bad">{error}</Alert>}
      {children}
    </Modal>
  );
}

/**
 * The dialog of one sticker action (8.13). `onDone(message)` closes it after a successful call; a stale version
 * or another error stays in the dialog.
 */
export function StickerActionDialog({
  sticker: s,
  action,
  onClose,
  onDone,
  onError,
}: {
  sticker: Sticker;
  action: StickerAction;
  onClose: () => void;
  onDone: (message: string) => void;
  /** Errors of the reason prompt (it has no error line of its own). */
  onError: (message: string) => void;
}) {
  const chargesOn = useFeature(PARKING_FEATURE.charges);
  const today = todayIST();
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [reason, setReason] = useState<ReplaceReason>('DAMAGED');
  const [f, setF] = useState<TagFields>({
    tagType: s.tagType,
    stickerNo: '',
    rfidUid: '',
    fastagId: '',
    fee: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const name = `${TAG_LABEL[s.tagType]} ${s.stickerNo}`;
  const call = async (fn: () => Promise<unknown>, message: string): Promise<string | void> => {
    try {
      await fn();
      onDone(message);
    } catch (e) {
      return parkingError(e);
    }
  };
  const version = s.version;

  if (action === 'REVOKE')
    return (
      <ConfirmReason
        open
        title={`Revoke ${name}`}
        description="The sticker can never be used again."
        confirmLabel="Revoke"
        maxLength={300}
        onCancel={onClose}
        onConfirm={async r => {
          const e = await call(() => svc.revokeSticker(s.id, { version, reason: r }), `${name} revoked.`);
          if (e) onError(e);
        }}
      />
    );
  if (action === 'RETURN')
    return (
      <ActionModal
        title={`Return ${name}`}
        confirmLabel="Mark returned"
        onClose={onClose}
        onConfirm={() =>
          call(
            () =>
              svc.returnSticker(s.id, { version, ...(date && date !== today ? { returnedOn: date } : {}) }),
            `${name} returned.`,
          )
        }
      >
        <Input
          label="Returned on"
          type="date"
          value={date}
          max={today}
          onChange={e => setDate(e.target.value)}
        />
      </ActionModal>
    );
  if (action === 'LOST')
    return (
      <ActionModal
        title={`Report ${name} lost`}
        description={s.tagType === 'RFID_TAG' ? 'The lost tag UID stays blocked for ever.' : undefined}
        confirmLabel="Mark lost"
        danger
        onClose={onClose}
        onConfirm={() =>
          call(
            () =>
              svc.lostSticker(s.id, {
                version,
                ...(date && date !== today ? { lostReportedOn: date } : {}),
                ...(note.trim() ? { note: note.trim() } : {}),
              }),
            `${name} marked lost.`,
          )
        }
      >
        <Input
          label="Reported lost on"
          type="date"
          value={date}
          max={today}
          onChange={e => setDate(e.target.value)}
        />
        <Input label="Note (optional)" value={note} maxLength={200} onChange={e => setNote(e.target.value)} />
      </ActionModal>
    );
  if (action === 'RENEW')
    return (
      <ActionModal
        title={`Renew ${name}`}
        description={
          s.validTo
            ? `Valid to ${dayText(s.validTo)} now; renewal extends it by the society's validity.`
            : undefined
        }
        confirmLabel="Renew"
        onClose={onClose}
        onConfirm={async () => {
          const e = tagErrors(f, chargesOn);
          setErrors(e);
          if (e.fee) return e.fee;
          const fee = tagBody(f, chargesOn).feePaise;
          return call(
            () => svc.renewSticker(s.id, { version, ...(fee !== undefined ? { feePaise: fee } : {}) }),
            `${name} renewed.`,
          );
        }}
      >
        {chargesOn && (
          <Input
            label="Fee (₹, optional)"
            inputMode="decimal"
            value={f.fee}
            error={errors.fee}
            hint="Leave empty for the society's sticker fee."
            onChange={e => setF(p => ({ ...p, fee: e.target.value }))}
          />
        )}
      </ActionModal>
    );
  // REPLACE: a new ISSUED sticker of the same type; a lost one becomes LOST, otherwise REPLACED
  return (
    <ActionModal
      title={`Replace ${name}`}
      description="A new sticker of the same type is issued to the same vehicle."
      confirmLabel="Replace"
      onClose={onClose}
      onConfirm={async () => {
        const e = tagErrors(f, chargesOn);
        setErrors(e);
        if (Object.keys(e).length) return Object.values(e)[0];
        const r = await (async () => {
          try {
            return await svc.replaceSticker(s.id, { version, reason, ...tagBody(f, chargesOn) });
          } catch (x) {
            return parkingError(x);
          }
        })();
        if (typeof r === 'string') return r;
        onDone(`${name} replaced by ${r.stickerNo}.`);
      }}
    >
      <Select
        label="Reason"
        value={reason}
        onChange={e => setReason(e.target.value as ReplaceReason)}
        options={[
          { value: 'DAMAGED', label: 'Damaged' },
          { value: 'LOST', label: 'Lost' },
          { value: 'OTHER', label: 'Other' },
        ]}
      />
      <TagInputs
        f={f}
        set={p => setF(prev => ({ ...prev, ...p }))}
        errors={errors}
        withFee={chargesOn}
        feeHint="Leave empty for the society's replacement fee."
      />
    </ActionModal>
  );
}
