'use client';
/**
 * Visitor photo (BR-27-54, BR-27-59): camera through `getUserMedia` when allowed, else the file input with
 * `capture="environment"`. The picture goes straight into the engine media queue (`addPhoto`); the form keeps only the
 * `photoLocalId`. The camera stream stops when the guard leaves the photo step.
 */
import { useEffect, useRef, useState } from 'react';
import { useGateEngine } from '@/lib/gate/GateProvider';
import { useT } from '@/lib/i18n';

export function PhotoCapture({
  photoLocalId,
  onChange,
  required,
  purpose = 'VISITOR_PHOTO',
  label,
}: {
  photoLocalId: string | null;
  onChange: (id: string | null) => void;
  required: boolean;
  /** Upload purpose of the media row (module 01): visitor and delivery photos, or a ticket photo (module 15). */
  purpose?: 'VISITOR_PHOTO' | 'SECURITY_EVIDENCE' | 'TICKET_PHOTO';
  /** Heading text; default "Photo". */
  label?: string;
}) {
  const { t } = useT();
  const engine = useGateEngine();
  const video = useRef<HTMLVideoElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [live, setLive] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState(false);

  const stop = () => {
    stream.current?.getTracks().forEach(tr => tr.stop());
    stream.current = null;
    setLive(false);
  };
  useEffect(() => () => stop(), []);
  useEffect(() => () => void (preview && URL.revokeObjectURL?.(preview)), [preview]);

  const keep = async (blob: Blob) => {
    setError(false);
    try {
      if (photoLocalId) await engine.removePhoto(photoLocalId);
      const id = await engine.addPhoto(blob, { purpose });
      setPreview(typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : null);
      onChange(id);
    } catch {
      setError(true);
    }
  };

  const openCamera = async () => {
    const media = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (!media?.getUserMedia) return file.current?.click();
    try {
      stream.current = await media.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      setLive(true);
      if (video.current) {
        video.current.srcObject = stream.current;
        await video.current.play().catch(() => undefined);
      }
    } catch {
      file.current?.click();
    }
  };

  const snap = () => {
    const v = video.current;
    if (!v) return;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth || 800;
    canvas.height = v.videoHeight || 600;
    canvas.getContext('2d')?.drawImage(v, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(b => b && void keep(b), 'image/jpeg', 0.7);
    stop();
  };

  const remove = async () => {
    if (photoLocalId) await engine.removePhoto(photoLocalId).catch(() => undefined);
    setPreview(null);
    onChange(null);
  };

  return (
    <div className="flex flex-col gap-2" data-testid="gate-photo">
      <span className="text-[1.125rem] font-semibold">
        {label ?? t('gate.visitor.photo.label')}{' '}
        {required ? t('gate.visitor.required') : t('gate.visitor.optional')}
      </span>
      <video
        ref={video}
        playsInline
        muted
        className={live ? 'max-h-[16rem] w-full max-w-md rounded-xl bg-black' : 'hidden'}
      />
      {photoLocalId && !live && (
        <div className="flex items-center gap-3">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- local object URL
            <img
              src={preview}
              alt={t('gate.visitor.photo.preview')}
              className="h-24 w-24 rounded-xl object-cover"
            />
          ) : (
            <span className="g-chip g-tone-ok">✓ {t('gate.visitor.photo.taken')}</span>
          )}
          <button type="button" className="g-btn" onClick={() => void remove()}>
            {t('gate.visitor.photo.remove')}
          </button>
        </div>
      )}
      <div className="flex flex-wrap gap-[var(--g-gap)]">
        {live ? (
          <>
            <button type="button" className="g-btn g-btn-primary" onClick={snap}>
              {t('gate.visitor.photo.capture')}
            </button>
            <button type="button" className="g-btn" onClick={stop}>
              {t('gate.visitor.cancel')}
            </button>
          </>
        ) : (
          <button type="button" className="g-btn" onClick={() => void openCamera()}>
            📷 {photoLocalId ? t('gate.visitor.photo.retake') : t('gate.visitor.photo.take')}
          </button>
        )}
      </div>
      <input
        ref={file}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        aria-label={t('gate.visitor.photo.file')}
        data-testid="gate-photo-file"
        onChange={e => {
          const f = e.target.files?.[0];
          if (f) void keep(f);
          e.target.value = '';
        }}
      />
      {error && (
        <p role="alert" className="text-[var(--g-bad)]">
          {t('gate.visitor.photo.error')}
        </p>
      )}
    </div>
  );
}
