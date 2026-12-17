'use client';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { cx } from '@/components/ui/cx';
import type { ViolationInput, ViolationType } from '@/types/parking.violations';
import { LIMITS, TYPE_LABEL, plateProblem } from './format';
import { PhotoField, type UploadedPhoto } from './PhotoField';

export interface SlotOption {
  id: number;
  slotCode: string;
}

export interface PlaceChip {
  label: string;
  slotId?: number | null;
}

/**
 * The record form shared by the admin "Record violation" dialog, the guard "Report violation" page and the resident
 * "Report parking problem" page: type, photos (1 to 5), plate (optional = unreadable), place (slot or words), note.
 */
export function ViolationForm({
  types,
  typeLabels = TYPE_LABEL,
  defaultType,
  defaultPlate,
  placeChips = [],
  slotSearch,
  busy,
  submitLabel = 'Send report',
  extra,
  serverError,
  onSubmit,
  onCancel,
}: {
  types: readonly ViolationType[];
  typeLabels?: Partial<Record<ViolationType, string>>;
  defaultType?: ViolationType;
  /** A plate to start with (the gate's vehicle lookup "Report this vehicle"). */
  defaultPlate?: string;
  /** Quick places (a resident's own slots): a tap fills the place and sends the chip's `slotId` (BR-19-42 merging). */
  placeChips?: PlaceChip[];
  /** Admin only: finds slots by code so the report carries `slotId` (merging works on slots, BR-19-42). */
  slotSearch?: (q: string) => Promise<SlotOption[]>;
  busy?: boolean;
  submitLabel?: string;
  /** Extra fields above the type (the resident's flat). */
  extra?: ReactNode;
  serverError?: string | null;
  onSubmit: (input: ViolationInput) => void | Promise<void>;
  onCancel?: () => void;
}) {
  const [type, setType] = useState<ViolationType>(defaultType ?? types[0]!);
  const [photos, setPhotos] = useState<UploadedPhoto[]>([]);
  const [plate, setPlate] = useState(defaultPlate ?? '');
  const [place, setPlace] = useState('');
  const [slot, setSlot] = useState<SlotOption | null>(null);
  const [slotQ, setSlotQ] = useState('');
  const [slotHits, setSlotHits] = useState<SlotOption[]>([]);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  // the chip whose words are still in the place field (typing over them drops its slotId)
  const chip = placeChips.find(c => c.label === place.trim()) ?? null;

  useEffect(() => {
    if (!slotSearch || slotQ.trim().length < 1 || slot) return;
    let live = true;
    const t = setTimeout(() => {
      slotSearch(slotQ)
        .then(r => live && setSlotHits(r))
        .catch(() => live && setSlotHits([]));
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [slotQ, slotSearch, slot]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (photos.length < LIMITS.photosMin) next.photos = 'Add at least one photo.';
    const p = plateProblem(plate);
    if (p) next.plate = p;
    const text = place.trim();
    if (!slot && text.length < LIMITS.placeMin)
      next.place = 'Say where: a slot or a place of 3 to 120 characters.';
    if (text.length > LIMITS.placeMax) next.place = 'Use at most 120 characters.';
    if (note.trim().length > LIMITS.noteMax) next.note = 'Use at most 500 characters.';
    setErrors(next);
    if (Object.keys(next).length) return;
    void onSubmit({
      violationType: type,
      regNo: plate.trim() || null,
      // a tapped own-slot chip sends its slotId; the words stay as the fallback place
      slotId: slot?.id ?? chip?.slotId ?? null,
      locationText: text || null,
      photoFileIds: photos.map(x => x.fileId),
      note: note.trim() || null,
    });
  };

  return (
    <form onSubmit={submit} aria-label="Violation report" noValidate>
      {extra}
      <Select
        label="What is wrong"
        required
        value={type}
        onChange={e => setType(e.target.value as ViolationType)}
        options={types.map(t => ({ value: t, label: typeLabels[t] ?? TYPE_LABEL[t] }))}
      />
      <PhotoField photos={photos} onChange={setPhotos} error={errors.photos} disabled={busy} />
      <Input
        label="Vehicle number"
        hint="Leave empty when the plate cannot be read."
        value={plate}
        autoCapitalize="characters"
        maxLength={LIMITS.regNoMax}
        placeholder="MH 12 AB 1234"
        error={errors.plate}
        onChange={e => setPlate(e.target.value.toUpperCase())}
      />
      {slotSearch && (
        <div className="mb-3">
          {slot ? (
            <p className="flex items-center gap-2 text-[14px]">
              Slot <b>{slot.slotCode}</b>
              <Button size="xs" variant="ghost" onClick={() => setSlot(null)}>
                Change
              </Button>
            </p>
          ) : (
            <>
              <Input
                label="Slot (optional)"
                value={slotQ}
                placeholder="B1-045"
                autoCapitalize="characters"
                onChange={e => setSlotQ(e.target.value.toUpperCase())}
              />
              {slotHits.length > 0 && slotQ.trim() && (
                <ul aria-label="Matching slots" className="-mt-1 mb-2 flex flex-wrap gap-1.5">
                  {slotHits.map(s => (
                    <li key={s.id}>
                      <Button
                        size="xs"
                        variant="glass"
                        onClick={() => {
                          setSlot(s);
                          setSlotHits([]);
                        }}
                      >
                        {s.slotCode}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}
      {placeChips.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5" aria-label="My slots">
          {placeChips.map(c => (
            <button
              key={c.label}
              type="button"
              aria-pressed={place === c.label}
              className={cx(
                'rounded-full px-3 py-1 text-[12.5px]',
                place === c.label ? 'bg-navy text-white' : 'bg-white/70',
              )}
              onClick={() => setPlace(c.label)}
            >
              {c.label}
            </button>
          ))}
        </div>
      )}
      <Input
        label={slotSearch ? 'Place (when no slot)' : 'Place'}
        hint="For example: Basement 1 near lift B, or in front of gate 2."
        value={place}
        maxLength={LIMITS.placeMax}
        error={errors.place}
        onChange={e => setPlace(e.target.value)}
      />
      <Textarea
        label="Note (optional)"
        value={note}
        maxLength={LIMITS.noteMax}
        error={errors.note}
        onChange={e => setNote(e.target.value)}
      />
      {serverError && (
        <p role="alert" className="mb-3 text-[13px] text-bad">
          {serverError}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {onCancel && (
          <Button variant="glass" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        )}
        <Button type="submit" loading={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
