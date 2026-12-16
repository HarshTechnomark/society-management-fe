'use client';
/**
 * Camera QR scan with the browser's `BarcodeDetector` (no npm decoder). Loaded lazily by Scan Pass. One stream at a
 * time; the stream stops as soon as a code is read or the scanner unmounts (BR-27-59). While the camera scans it
 * marks the guard as active so a long scan does not idle-lock the console.
 */
import { useEffect, useRef } from 'react';
import { useT } from '@/lib/i18n';
import { markGateActivity } from '@/lib/gate/session/idle';

/** How often a running scan tells the idle-lock timer the guard is busy (BR-27-8). */
const ACTIVITY_EVERY_MS = 5_000;

export interface ScannerProps {
  onResult: (text: string) => void;
  onError: (code: 'CAMERA_DENIED' | 'SCAN_UNREADABLE') => void;
}

interface DetectorLike {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
type DetectorCtor = new (opts: { formats: string[] }) => DetectorLike;

/** True when this browser can read QR codes from the camera. */
export const qrScanSupported = (): boolean =>
  typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;

export default function QrScanner({ onResult, onError }: ScannerProps) {
  const { t } = useT();
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;
    let done = false;
    const stop = () => {
      done = true;
      if (timer) clearInterval(timer);
      stream?.getTracks().forEach(tr => tr.stop());
      stream = null;
    };
    void (async () => {
      try {
        const Ctor = (window as unknown as { BarcodeDetector: DetectorCtor }).BarcodeDetector;
        const detector = new Ctor({ formats: ['qr_code'] });
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
        if (done) return stop();
        const v = video.current;
        if (!v) return stop();
        v.srcObject = stream;
        await v.play().catch(() => undefined);
        let lastMark = 0;
        timer = setInterval(async () => {
          if (done) return;
          const now = Date.now();
          if (now - lastMark >= ACTIVITY_EVERY_MS) {
            lastMark = now;
            markGateActivity();
          }
          if (v.readyState < 2) return;
          try {
            const codes = await detector.detect(v);
            const text = codes[0]?.rawValue;
            if (text && !done) {
              stop();
              onResult(text);
            }
          } catch {
            /* next frame */
          }
        }, 200);
      } catch {
        stop();
        onError('CAMERA_DENIED');
      }
    })();
    return stop;
  }, [onResult, onError]);

  return (
    <div className="flex flex-col items-center gap-2" data-testid="gate-qr-scanner">
      <video
        ref={video}
        playsInline
        muted
        aria-label={t('gate.pass.cameraView')}
        className="aspect-square w-full max-w-[24rem] rounded-2xl bg-black object-cover"
      />
      <p>{t('gate.pass.pointCamera')}</p>
    </div>
  );
}
