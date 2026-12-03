'use client';
import { useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { useFeature } from '@/hooks/useFeature';
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import { ApiError } from '@/lib/apiClient';
import {
  TAG_TYPES,
  parkingVehiclesService as svc,
  type Sticker,
  type StickerIssueInput,
  type TagType,
} from '@/services/parking.vehicles';
import { PARKING_FEATURE, TAG_LABEL, parkingError } from '../vehicles/format';

export interface VehicleRef {
  id: number;
  regNoDisplay: string;
  unitLabel: string;
}

/** Tag fields of BR-19-36, upper-cased as the API stores them. */
export interface TagFields {
  tagType: TagType;
  stickerNo: string;
  rfidUid: string;
  fastagId: string;
  fee: string;
}

/** Client checks of 8.13 (the API checks again). */
export function tagErrors(f: TagFields, withFee: boolean): Record<string, string> {
  const e: Record<string, string> = {};
  const no = f.stickerNo.trim().toUpperCase();
  if (no && !/^[A-Z0-9/-]{3,30}$/.test(no)) e.stickerNo = 'Use 3 to 30 letters, digits, "/" or "-".';
  if (f.tagType === 'RFID_TAG' && !/^[0-9A-F]{8,64}$/.test(f.rfidUid.trim().toUpperCase()))
    e.rfidUid = 'Enter the tag UID: 8 to 64 hexadecimal characters.';
  if (f.tagType === 'FASTAG_LINKED' && !/^[0-9A-F]{16,32}$/.test(f.fastagId.trim().toUpperCase()))
    e.fastagId = 'Enter the FASTag ID: 16 to 32 hexadecimal characters.';
  if (withFee && f.fee.trim()) {
    const p = Math.round(Number(f.fee) * 100);
    if (!Number.isFinite(p) || p < 0 || p > 100_000) e.fee = 'Enter a fee from ₹0 to ₹1,000.';
  }
  return e;
}

/** The tag part of an issue or replace body: only the field the tag type needs; fee only when charges are on. */
export function tagBody(f: TagFields, withFee: boolean) {
  const no = f.stickerNo.trim().toUpperCase();
  return {
    ...(no ? { stickerNo: no } : {}),
    ...(f.tagType === 'RFID_TAG' ? { rfidUid: f.rfidUid.trim().toUpperCase() } : {}),
    ...(f.tagType === 'FASTAG_LINKED' ? { fastagId: f.fastagId.trim().toUpperCase() } : {}),
    ...(withFee && f.fee.trim() ? { feePaise: Math.round(Number(f.fee) * 100) } : {}),
  };
}

/** Sticker number, RFID UID or FASTag ID, and the fee: shared by Issue and Replace. */
export function TagInputs({
  f,
  set,
  errors,
  withFee,
  feeHint,
}: {
  f: TagFields;
  set: (p: Partial<TagFields>) => void;
  errors: Record<string, string>;
  withFee: boolean;
  feeHint: string;
}) {
  return (
    <>
      <Input
        label="Sticker number (optional)"
        value={f.stickerNo}
        maxLength={30}
        hint="Leave empty to use the next number, like PKS/2026-27/000045."
        error={errors.stickerNo}
        onChange={e => set({ stickerNo: e.target.value })}
      />
      {f.tagType === 'RFID_TAG' && (
        <Input
          label="RFID tag UID"
          required
          value={f.rfidUid}
          maxLength={64}
          error={errors.rfidUid}
          onChange={e => set({ rfidUid: e.target.value })}
        />
      )}
      {f.tagType === 'FASTAG_LINKED' && (
        <Input
          label="FASTag ID"
          required
          value={f.fastagId}
          maxLength={32}
          error={errors.fastagId}
          onChange={e => set({ fastagId: e.target.value })}
        />
      )}
      {withFee && (
        <Input
          label="Fee (₹, optional)"
          inputMode="decimal"
          value={f.fee}
          hint={feeHint}
          error={errors.fee}
          onChange={e => set({ fee: e.target.value })}
        />
      )}
    </>
  );
}

/** Finds an ACTIVE vehicle by number (8.11 list, `q` fragment). */
function VehiclePicker({
  value,
  onChange,
  error,
}: {
  value: VehicleRef | null;
  onChange: (v: VehicleRef | null) => void;
  error?: string;
}) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<VehicleRef[]>([]);
  const [searched, setSearched] = useState(false);
  const search = async (text: string) => {
    setQ(text);
    if (text.trim().length < 2) {
      setFound([]);
      setSearched(false);
      return;
    }
    try {
      const r = await svc.list({ q: text.trim(), status: ['ACTIVE'], limit: 20 });
      setFound(r.items.map(v => ({ id: v.id, regNoDisplay: v.regNoDisplay, unitLabel: v.unit.label })));
    } catch {
      setFound([]);
    }
    setSearched(true);
  };
  return (
    <div>
      <Input
        label="Search vehicle"
        type="search"
        value={q}
        placeholder="MH12AB"
        hint="Type at least 2 characters of the number. Only active vehicles get stickers."
        onChange={e => void search(e.target.value)}
      />
      <Select
        label="Vehicle"
        value={value ? String(value.id) : ''}
        error={error}
        onChange={e => onChange(found.find(v => v.id === Number(e.target.value)) ?? null)}
        options={[
          {
            value: '',
            label: searched && found.length === 0 ? 'No active vehicle found' : 'Choose a vehicle',
          },
          ...found.map(v => ({ value: String(v.id), label: `${v.regNoDisplay} · ${v.unitLabel}` })),
        ]}
      />
    </div>
  );
}

/** Issue a sticker or tag (8.13 POST, Idempotency-Key). `vehicle` fixes the vehicle (from the vehicle drawer). */
export function IssueStickerDialog({
  vehicle,
  onClose,
  onDone,
}: {
  vehicle?: VehicleRef;
  onClose: () => void;
  onDone: (s: Sticker) => void;
}) {
  const toast = useToast();
  const chargesOn = useFeature(PARKING_FEATURE.charges);
  const today = todayIST();
  const [picked, setPicked] = useState<VehicleRef | null>(vehicle ?? null);
  const [f, setF] = useState<TagFields>({
    tagType: 'STICKER',
    stickerNo: '',
    rfidUid: '',
    fastagId: '',
    fee: '',
  });
  const [issuedOn, setIssuedOn] = useState(today);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<TagFields>) => setF(prev => ({ ...prev, ...p }));
  const earliest = addDaysIST(today, -30);

  const submit = async () => {
    const e = tagErrors(f, chargesOn);
    if (!picked) e.vehicleId = 'Choose the vehicle.';
    if (issuedOn && (issuedOn < earliest || issuedOn > today)) e.issuedOn = 'Use a date in the last 30 days.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    setError(null);
    try {
      const body: StickerIssueInput = {
        vehicleId: picked!.id,
        tagType: f.tagType,
        ...tagBody(f, chargesOn),
        ...(issuedOn && issuedOn !== today ? { issuedOn } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      };
      const s = await svc.issueSticker(body);
      toast.show(`${TAG_LABEL[s.tagType]} ${s.stickerNo} issued.`);
      onDone(s);
    } catch (x) {
      if (x instanceof ApiError && x.code === 'VALIDATION_FAILED' && x.errors?.length)
        setErrors(Object.fromEntries(x.errors.map(r => [r.field, r.message])));
      setError(parkingError(x));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Issue sticker"
      description={vehicle ? `${vehicle.regNoDisplay} · ${vehicle.unitLabel}` : undefined}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void submit()}>
            Issue
          </Button>
        </>
      }
    >
      {error && <Alert tone="bad">{error}</Alert>}
      {!vehicle && <VehiclePicker value={picked} onChange={setPicked} error={errors.vehicleId} />}
      <Select
        label="Type"
        value={f.tagType}
        onChange={e => set({ tagType: e.target.value as TagType })}
        options={TAG_TYPES.map(t => ({ value: t, label: TAG_LABEL[t] }))}
      />
      <TagInputs
        f={f}
        set={set}
        errors={errors}
        withFee={chargesOn}
        feeHint="Leave empty for the society's sticker fee. A fee above ₹0 is added to the flat's bill."
      />
      <Input
        label="Issued on"
        type="date"
        value={issuedOn}
        min={earliest}
        max={today}
        error={errors.issuedOn}
        onChange={e => setIssuedOn(e.target.value)}
      />
      <Input label="Note (optional)" value={note} maxLength={200} onChange={e => setNote(e.target.value)} />
    </Modal>
  );
}
