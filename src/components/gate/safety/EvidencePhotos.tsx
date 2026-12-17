'use client';
/**
 * Evidence photos for patrol scans and incidents (BR-27-54, BR-27-59): the camera opens through
 * `<input type="file" accept="image/*" capture="environment">`; each picture goes straight into the engine media
 * queue with purpose `SECURITY_EVIDENCE` and the form keeps only the `photoLocalId`s.
 */
import { useEffect, useRef, useState } from 'react';
import { useGateEngine } from '@/lib/gate/GateProvider';
import { useT } from '@/lib/i18n';

export function EvidencePhotos({
  ids,
  onChange,
  max,
}: {
  ids: string[];
  onChange: (ids: string[]) => void;
  max: number;
}) {
  const { t } = useT();
  const engine = useGateEngine();
  const input = useRef<HTMLInputElement>(null);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(
    () => () => {
      Object.values(previews).forEach(u => URL.revokeObjectURL?.(u));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- revoke on unmount only
    [],
  );

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setError(false);
    const next = [...ids];
    const urls: Record<string, string> = {};
    try {
      for (const f of Array.from(files).slice(0, max - ids.length)) {
        const id = await engine.addPhoto(f, { purpose: 'SECURITY_EVIDENCE' });
        next.push(id);
        if (typeof URL.createObjectURL === 'function') urls[id] = URL.createObjectURL(f);
      }
    } catch {
      setError(true);
    } finally {
      setPreviews(p => ({ ...p, ...urls }));
      onChange(next);
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const remove = async (id: string) => {
    onChange(ids.filter(x => x !== id));
    await engine.removePhoto(id).catch(() => undefined);
  };

  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="gate-evidence">
      <div className="flex flex-wrap gap-2">
        {ids.map((id, i) => (
          <div
            key={id}
            className="relative flex h-24 w-24 items-center justify-center overflow-hidden rounded-xl border"
          >
            {previews[id] ? (
              // eslint-disable-next-line @next/next/no-img-element -- local blob preview
              <img
                src={previews[id]}
                alt={t('gate.safety.photo.n', { n: i + 1 })}
                className="h-full w-full object-cover"
              />
            ) : (
              <span>📷 {i + 1}</span>
            )}
            <button
              type="button"
              className="absolute top-0 right-0 flex h-12 w-12 items-center justify-center bg-black/60 text-white"
              aria-label={t('gate.safety.photo.remove', { n: i + 1 })}
              onClick={() => void remove(id)}
            >
              ✕
            </button>
          </div>
        ))}
      </div>
      {ids.length < max && (
        <button type="button" className="g-btn w-fit" disabled={busy} onClick={() => input.current?.click()}>
          📷 {t('gate.safety.photo.add')} ({ids.length}/{max})
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        multiple={max > 1}
        className="hidden"
        data-testid="gate-evidence-input"
        onChange={e => void add(e.target.files)}
      />
      {error && (
        <p role="alert" className="g-tone-red rounded-xl p-2 font-semibold">
          ! {t('gate.safety.err.photo')}
        </p>
      )}
    </div>
  );
}
