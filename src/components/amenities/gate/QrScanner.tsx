'use client';
import { useEffect, useRef, useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';

interface Detector {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}
type DetectorCtor = new (opts: { formats: string[] }) => Detector;

/** True when this browser can scan QR codes with the camera (BarcodeDetector + getUserMedia). */
export function canScan(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector === 'function' &&
    !!navigator.mediaDevices?.getUserMedia
  );
}

/**
 * The browser camera reading one QR code (spec 11.6 "Scan QR"). It stops the camera as soon as a code is read or the
 * scanner closes. Browsers without `BarcodeDetector` get the booking number form instead.
 */
export function QrScanner({ onResult, onClose }: { onResult: (text: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<string | null>(() =>
    canScan() ? null : 'This device cannot scan QR codes. Enter the booking number instead.',
  );
  const done = useRef(onResult);
  useEffect(() => {
    done.current = onResult;
  });
  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    let live = true;
    const Ctor = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
    if (!Ctor || !navigator.mediaDevices?.getUserMedia) return;
    const detector = new Ctor({ formats: ['qr_code'] });
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then(async s => {
        if (!live) {
          s.getTracks().forEach(t => t.stop());
          return;
        }
        stream = s;
        const v = video.current;
        if (!v) return;
        v.srcObject = s;
        await v.play().catch(() => {});
        const tick = async () => {
          if (!live) return;
          try {
            const found = await detector.detect(v);
            if (found[0]?.rawValue) {
              live = false;
              stream?.getTracks().forEach(t => t.stop());
              done.current(found[0].rawValue);
              return;
            }
          } catch {
            /* frame not ready */
          }
          timer = window.setTimeout(tick, 250);
        };
        void tick();
      })
      .catch(
        () => live && setProblem('The camera could not be opened. Allow camera access or enter the number.'),
      );
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach(t => t.stop());
    };
  }, []);
  return (
    <section aria-label="QR scanner" className="grid gap-2">
      {problem ? (
        <Alert tone="warn">{problem}</Alert>
      ) : (
        <video
          ref={video}
          muted
          playsInline
          aria-label="Camera"
          className="aspect-square w-full max-w-[420px] justify-self-center rounded-2xl bg-black object-cover"
        />
      )}
      <Button variant="glass" onClick={onClose}>
        Close scanner
      </Button>
    </section>
  );
}
