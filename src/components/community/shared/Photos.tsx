'use client';
/**
 * Photos of module 26 (BR-26-10, 60): `PhotoGrid` shows the signed URLs the API sent (short-lived: reload the item
 * after `expiresAt`), `PhotoUploader` adds up to `max` photos through the module 01 upload flow with purpose
 * `COMMUNITY_PHOTO` (jpeg / png / webp, 5 MB) and reports the file ids the create or edit call sends as `photoFileIds`.
 */
import { useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { useT } from '@/lib/i18n';
import { fileUploadAvailable, uploadFile } from '@/lib/fileUpload';
import type { Photo } from '@/types/community';

export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

/** One to six photos: one fills the width, more go in a 2- or 3-column grid; a horizontal strip with `strip`. */
export function PhotoGrid({
  photos,
  alt,
  strip = false,
  onOpen,
}: {
  photos: Photo[];
  alt: string;
  strip?: boolean;
  onOpen?: (index: number) => void;
}) {
  const { t } = useT();
  if (photos.length === 0) return null;
  return (
    <ul
      data-testid="photo-grid"
      className={cx(
        strip
          ? 'flex snap-x gap-2 overflow-x-auto'
          : cx(
              'grid gap-1.5',
              photos.length === 1 ? 'grid-cols-1' : photos.length === 2 ? 'grid-cols-2' : 'grid-cols-3',
            ),
      )}
    >
      {photos.map((p, i) => (
        <li key={p.fileId} className={cx(strip && 'w-[70%] max-w-[320px] shrink-0 snap-start')}>
          <button
            type="button"
            className="block w-full overflow-hidden rounded-xl focus-visible:outline-2"
            onClick={() => onOpen?.(i)}
            aria-label={t('community.photos.open', { n: i + 1, total: photos.length })}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived file URLs */}
            <img
              src={p.url}
              alt={`${alt} ${i + 1}`}
              loading="lazy"
              className={cx(
                'w-full object-cover',
                photos.length === 1 && !strip ? 'max-h-[360px]' : 'aspect-square',
              )}
            />
          </button>
        </li>
      ))}
    </ul>
  );
}

export interface UploadedPhoto {
  fileId: number;
  name: string;
  /** Local preview (object URL) while the form is open. */
  previewUrl: string | null;
}

interface Slot {
  key: string;
  name: string;
  busy: boolean;
  error: string | null;
  fileId: number | null;
  previewUrl: string | null;
}

/**
 * "Add photos" (camera or gallery on phones), at most `max`, progress per photo. `value` is the file ids already
 * attached (edit form); `onChange` gets the ids in order. `onBusyChange(true)` while any upload runs so the form keeps
 * Save disabled.
 */
export function PhotoUploader({
  max,
  value,
  onChange,
  onBusyChange,
  existing = [],
}: {
  max: number;
  value: number[];
  onChange: (fileIds: number[]) => void;
  onBusyChange?: (busy: boolean) => void;
  /** Photos already on the item (edit): shown with a remove button. */
  existing?: Photo[];
}) {
  const { t } = useT();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const available = fileUploadAvailable();
  const kept = existing.filter(p => value.includes(p.fileId));
  const count = kept.length + slots.filter(s => !s.error).length;
  const left = Math.max(0, max - count);

  const idsOf = (list: Slot[], keep: Photo[]) => [
    ...keep.map(p => p.fileId),
    ...list.filter(s => s.fileId !== null).map(s => s.fileId as number),
  ];

  async function add(files: FileList | null) {
    if (!files) return;
    const picked = Array.from(files).slice(0, left);
    const next: Slot[] = picked.map((f, i) => {
      const bad = f.type && !PHOTO_TYPES.includes(f.type);
      const big = f.size > PHOTO_MAX_BYTES;
      return {
        key: `${Date.now()}-${i}-${f.name}`,
        name: f.name,
        busy: !bad && !big,
        error: bad ? t('community.photos.badType') : big ? t('community.photos.tooBig') : null,
        fileId: null,
        previewUrl: typeof URL.createObjectURL === 'function' && !bad ? URL.createObjectURL(f) : null,
      };
    });
    let current = [...slots, ...next];
    setSlots(current);
    const uploads = picked.map(async (f, i) => {
      const slot = next[i];
      if (!slot.busy) return;
      try {
        const r = await uploadFile(f, 'COMMUNITY_PHOTO');
        current = current.map(s => (s.key === slot.key ? { ...s, busy: false, fileId: r.fileId } : s));
      } catch {
        current = current.map(s =>
          s.key === slot.key ? { ...s, busy: false, error: t('community.photos.failed') } : s,
        );
      }
      setSlots(current);
    });
    if (next.some(s => s.busy)) onBusyChange?.(true);
    await Promise.all(uploads);
    onBusyChange?.(false);
    onChange(idsOf(current, kept));
    if (input.current) input.current.value = '';
  }

  function removeSlot(key: string) {
    const list = slots.filter(s => s.key !== key);
    setSlots(list);
    onChange(idsOf(list, kept));
  }
  function removeExisting(fileId: number) {
    const keep = kept.filter(p => p.fileId !== fileId);
    onChange(idsOf(slots, keep));
  }

  return (
    <div data-testid="photo-uploader">
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={input}
          id={id}
          type="file"
          accept={PHOTO_TYPES.join(',')}
          multiple
          className="sr-only"
          disabled={!available || left === 0}
          onChange={e => void add(e.target.files)}
        />
        <Button
          size="sm"
          variant="glass"
          disabled={!available || left === 0}
          onClick={() => input.current?.click()}
        >
          {t('community.photos.add')}
        </Button>
        <span className="text-[12.5px] text-muted">{t('community.photos.count', { n: count, max })}</span>
      </div>
      {!available && <p className="mt-1.5 text-[12.5px] text-muted">{t('community.photos.unavailable')}</p>}
      {(kept.length > 0 || slots.length > 0) && (
        <ul className="mt-2 grid grid-cols-3 gap-2 min-[600px]:grid-cols-6">
          {kept.map(p => (
            <li key={`e${p.fileId}`} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- signed file URL */}
              <img src={p.url} alt="" className="aspect-square w-full rounded-lg object-cover" />
              <RemoveButton label={t('community.photos.remove')} onClick={() => removeExisting(p.fileId)} />
            </li>
          ))}
          {slots.map(s => (
            <li key={s.key} className="relative" aria-busy={s.busy || undefined}>
              {s.previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- local object URL preview
                <img src={s.previewUrl} alt="" className="aspect-square w-full rounded-lg object-cover" />
              ) : (
                <div className="aspect-square w-full rounded-lg bg-[rgba(20,35,44,0.08)]" />
              )}
              {s.busy && (
                <span className="absolute inset-x-1 bottom-1 rounded bg-white/85 px-1 text-[11px]">
                  {t('community.photos.uploading')}
                </span>
              )}
              {s.error && (
                <span role="alert" className="mt-1 block text-[11.5px] font-medium text-bad">
                  {s.error}
                </span>
              )}
              {!s.busy && (
                <RemoveButton label={t('community.photos.remove')} onClick={() => removeSlot(s.key)} />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="absolute top-1 right-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-white/90 text-[13px] font-bold"
    >
      ×
    </button>
  );
}
