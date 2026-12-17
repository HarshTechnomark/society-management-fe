'use client';
/**
 * Reads a checkpoint (spec 27 F13, BR-27-59): camera QR through `BarcodeDetector` (the `https://gate.societyapp.in/cp/`
 * prefix is stripped), an NFC tag through Web NFC `NDEFReader` where the browser has it (asked on first NFC scan),
 * or the code typed by hand. The guard stays "active" while scanning so the console does not idle-lock.
 */
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { markGateActivity } from '@/lib/gate/session/idle';
import { useT, type MessageKey } from '@/lib/i18n';
import type { ScanMethod } from '@/types/gate';
import { qrScanSupported } from '@/components/gate/pass/QrScanner';
import { nfcToken, stripToken } from './patrol';

const QrScanner = lazy(() => import('@/components/gate/pass/QrScanner'));

const ACTIVITY_MS = 5_000;

interface NdefReaderLike {
  scan(opts?: { signal?: AbortSignal }): Promise<void>;
  onreading: ((e: { serialNumber?: string }) => void) | null;
  onreadingerror: (() => void) | null;
}
type NdefCtor = new () => NdefReaderLike;

export const nfcSupported = (): boolean => typeof window !== 'undefined' && 'NDEFReader' in window;

type Mode = 'QR' | 'NFC' | 'CODE';

export function CheckpointScan({ onToken }: { onToken: (token: string, method: ScanMethod) => void }) {
  const { t } = useT();
  const qr = qrScanSupported();
  const nfc = nfcSupported();
  const [mode, setMode] = useState<Mode>(qr ? 'QR' : nfc ? 'NFC' : 'CODE');
  const [code, setCode] = useState('');
  const [error, setError] = useState<MessageKey | null>(null);
  const abort = useRef<AbortController | null>(null);

  // a scan screen is activity (BR-27-8)
  useEffect(() => {
    markGateActivity();
    const id = setInterval(markGateActivity, ACTIVITY_MS);
    return () => clearInterval(id);
  }, []);

  const onQr = useCallback(
    (text: string) => {
      const tok = stripToken(text);
      if (tok) onToken(tok, 'QR');
      else setError('gate.safety.patrol.notCheckpoint');
    },
    [onToken],
  );
  const onQrError = useCallback((c: 'CAMERA_DENIED' | 'SCAN_UNREADABLE') => {
    setError(c === 'CAMERA_DENIED' ? 'gate.safety.patrol.cameraBlocked' : 'gate.safety.patrol.notCheckpoint');
    setMode('CODE');
  }, []);

  useEffect(() => {
    if (mode !== 'NFC' || !nfc) return;
    const ctl = new AbortController();
    abort.current = ctl;
    void (async () => {
      try {
        const Ctor = (window as unknown as { NDEFReader: NdefCtor }).NDEFReader;
        const reader = new Ctor();
        reader.onreading = e => {
          const tok = nfcToken(e.serialNumber);
          if (tok) {
            ctl.abort();
            onToken(tok, 'NFC');
          } else setError('gate.safety.patrol.notCheckpoint');
        };
        reader.onreadingerror = () => setError('gate.safety.patrol.nfcUnreadable');
        await reader.scan({ signal: ctl.signal });
      } catch {
        if (!ctl.signal.aborted) {
          setError('gate.safety.patrol.nfcBlocked');
          setMode('CODE');
        }
      }
    })();
    return () => ctl.abort();
  }, [mode, nfc, onToken]);

  const submitCode = () => {
    const tok = stripToken(code) ?? nfcToken(code.trim());
    if (!tok) return setError('gate.safety.patrol.codeInvalid');
    onToken(tok, stripToken(code) ? 'QR' : 'NFC');
  };

  const modes: { id: Mode; key: MessageKey; show: boolean }[] = [
    { id: 'QR', key: 'gate.safety.patrol.modeQr', show: qr },
    { id: 'NFC', key: 'gate.safety.patrol.modeNfc', show: nfc },
    { id: 'CODE', key: 'gate.safety.patrol.modeCode', show: true },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="gate-cp-scan">
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('gate.safety.patrol.how')}>
        {modes
          .filter(m => m.show)
          .map(m => (
            <button
              key={m.id}
              type="button"
              aria-pressed={mode === m.id}
              className={`g-btn min-w-0 ${mode === m.id ? 'g-btn-primary' : ''}`}
              onClick={() => {
                setError(null);
                setMode(m.id);
              }}
            >
              {t(m.key)}
            </button>
          ))}
      </div>
      {mode === 'QR' && (
        <Suspense fallback={<p>{t('gate.safety.loading')}</p>}>
          <QrScanner onResult={onQr} onError={onQrError} />
        </Suspense>
      )}
      {mode === 'NFC' && (
        <p className="g-tone-blue rounded-xl p-4 text-[1.25rem]" aria-live="polite">
          📶 {t('gate.safety.patrol.nfcHold')}
        </p>
      )}
      {mode === 'CODE' && (
        <form
          className="flex min-w-0 flex-col gap-2"
          onSubmit={e => {
            e.preventDefault();
            submitCode();
          }}
        >
          <label className="flex flex-col gap-1">
            <span className="font-semibold">{t('gate.safety.patrol.codeLabel')}</span>
            <input
              value={code}
              onChange={e => setCode(e.target.value)}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              maxLength={80}
              className="min-h-[3.5rem] rounded-xl border px-3 text-[1.25rem] tracking-wider"
            />
          </label>
          <button type="submit" className="g-btn g-btn-primary">
            {t('gate.safety.patrol.useCode')}
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="g-tone-red rounded-xl p-3 font-semibold">
          ! {t(error)}
        </p>
      )}
    </div>
  );
}
