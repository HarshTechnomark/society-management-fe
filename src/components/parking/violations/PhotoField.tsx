'use client';
import { useId, useState } from 'react';
import { fileUploadAvailable, uploadFile } from '@/lib/fileUpload';
import { LIMITS } from './format';

export interface UploadedPhoto {
  fileId: number;
  name: string;
}

/**
 * Camera photos of a violation (BR-19-40: 1 to 5, purpose `PARKING_RECORD`). Each photo is uploaded when picked, so
 * the form sends only file ids. Without an uploader the field says so (the API then answers VIOLATION_PHOTO_REQUIRED).
 */
export function PhotoField({
  photos,
  onChange,
  error,
  disabled,
}: {
  photos: UploadedPhoto[];
  onChange: (next: UploadedPhoto[]) => void;
  error?: string | null;
  disabled?: boolean;
}) {
  const id = useId();
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const can = fileUploadAvailable();
  const full = photos.length >= LIMITS.photosMax;
  return (
    <div className="mb-3">
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-semibold">
        Photos (1 to {LIMITS.photosMax}) <span className="text-bad">*</span>
      </label>
      <input
        id={id}
        type="file"
        accept="image/png,image/jpeg"
        capture="environment"
        multiple
        disabled={disabled || !can || full || uploading}
        className="block w-full text-[14px]"
        onChange={async e => {
          const list = Array.from(e.target.files ?? []);
          e.target.value = '';
          setProblem(null);
          setUploading(true);
          const next = [...photos];
          try {
            for (const f of list) {
              if (next.length >= LIMITS.photosMax) {
                setProblem(`You can add up to ${LIMITS.photosMax} photos.`);
                break;
              }
              const up = await uploadFile(f, 'PARKING_RECORD');
              next.push({ fileId: up.fileId, name: f.name });
            }
          } catch {
            setProblem('A photo could not be uploaded. Try again.');
          } finally {
            onChange(next);
            setUploading(false);
          }
        }}
      />
      {uploading && <p className="mt-1 text-[12.5px] text-muted">Uploading…</p>}
      {!can && <p className="mt-1 text-[12.5px] text-muted">Photo upload is not available yet.</p>}
      {photos.length > 0 && (
        <ul aria-label="Attached photos" className="mt-2 flex flex-wrap gap-2">
          {photos.map((p, i) => (
            <li
              key={`${p.fileId}-${i}`}
              className="inline-flex items-center gap-1 rounded-full bg-white/70 px-2.5 py-1 text-[12px]"
            >
              <span className="max-w-[9rem] truncate">{p.name}</span>
              <button
                type="button"
                aria-label={`Remove ${p.name}`}
                className="font-bold"
                onClick={() => onChange(photos.filter((_, j) => j !== i))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      {(problem || error) && (
        <p role="alert" className="mt-1 text-[12.5px] text-bad">
          {problem ?? error}
        </p>
      )}
    </div>
  );
}
