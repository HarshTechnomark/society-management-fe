'use client';
/**
 * Camera QR scan for the daily screens (staff card, amenity booking): the Scan Pass scanner (`BarcodeDetector`,
 * lazy loaded, one stream, stops on read or unmount, keeps the idle lock away). Hidden when the browser cannot scan;
 * the screens then offer the typed code. Tests pass their own `Scanner`.
 */
import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react';
import { useT } from '@/lib/i18n';
import { qrScanSupported, type ScannerProps } from '../pass/QrScanner';

const LazyScanner = lazy(() => import('../pass/QrScanner'));

export interface ScanOptions {
  Scanner?: ComponentType<ScannerProps>;
  scanSupported?: boolean;
}

export function ScanButton({
  onResult,
  disabled,
  Scanner = LazyScanner,
  scanSupported,
  labelKey = 'gate.daily.scan',
}: ScanOptions & {
  onResult: (text: string) => void;
  disabled?: boolean;
  labelKey?: 'gate.daily.scan';
}) {
  const { t } = useT();
  const [can, setCan] = useState(scanSupported ?? false);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (scanSupported === undefined) void Promise.resolve().then(() => setCan(qrScanSupported()));
  }, [scanSupported]);
  if (!can) return null;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {open ? (
        <>
          <Suspense fallback={<p>{t('gate.daily.loading')}</p>}>
            <Scanner
              onResult={text => {
                setOpen(false);
                onResult(text);
              }}
              onError={() => {
                setOpen(false);
                setFailed(true);
              }}
            />
          </Suspense>
          <button type="button" className="g-btn self-start" onClick={() => setOpen(false)}>
            {t('gate.visitor.cancel')}
          </button>
        </>
      ) : (
        <button
          type="button"
          className="g-btn self-start"
          disabled={disabled}
          onClick={() => {
            setFailed(false);
            setOpen(true);
          }}
        >
          ⌗ {t(labelKey)}
        </button>
      )}
      {failed && (
        <p role="alert" className="text-[var(--g-bad)]">
          {t('gate.daily.scanFailed')}
        </p>
      )}
    </div>
  );
}
