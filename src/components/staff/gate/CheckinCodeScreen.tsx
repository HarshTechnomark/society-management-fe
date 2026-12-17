'use client';
import { GateLink as Link } from '@/components/gate/shell/GateLink';
import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Page } from '@/components/common/PageHead';
import { Alert } from '@/components/ui/Alert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { ApiError } from '@/lib/apiClient';
import { useMe } from '@/lib/auth';
import { gateStaffService as svc } from '@/services/staff.gate';
import type { CheckinCode } from '@/types/staff';
import { staffError } from '../format';
import { CODE_REFRESH_MS, GATE_STAFF_PATH } from './gateFormat';

/** The rotating code drawn large; the payload never leaves the page. */
function BigQr({ value }: { value: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(value, { margin: 1, width: 420, errorCorrectionLevel: 'M' })
      .then(url => live && setSrc(url))
      .catch(() => live && setSrc(null));
    return () => {
      live = false;
    };
  }, [value]);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      width={420}
      height={420}
      alt="Self check-in code"
      className="aspect-square w-full max-w-[420px] rounded-3xl bg-white p-3"
    />
  ) : (
    <div
      role="img"
      aria-label="Loading the code"
      className="aspect-square w-full max-w-[420px] animate-pulse rounded-3xl bg-white/70"
    />
  );
}

/**
 * Spec 11.3 Self check-in code (8.23 `GET /gate/staff/checkin-code`, BR-20-33): full-screen rotating QR with the
 * society name, fetched again every 50 seconds. Staff scan it in the staff app to check in or out.
 */
export function CheckinCodeScreen() {
  const { me } = useMe(false);
  const society = me?.memberships.find(m => m.societyId === me.activeSocietyId)?.societyName ?? '';
  const [code, setCode] = useState<CheckinCode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [disabled, setDisabled] = useState(false);

  const onCode = useCallback((c: CheckinCode) => {
    setCode(c);
    setError(null);
  }, []);
  const onFail = useCallback((x: unknown) => {
    setError(staffError(x));
    if (x instanceof ApiError && x.code === 'SELF_CHECKIN_DISABLED') {
      setDisabled(true);
      setCode(null);
    }
  }, []);
  const fetchCode = useCallback(() => svc.checkinCode().then(onCode, onFail), [onCode, onFail]);

  useEffect(() => {
    if (disabled) return;
    svc.checkinCode().then(onCode, onFail);
    const t = window.setInterval(() => void fetchCode(), CODE_REFRESH_MS);
    return () => window.clearInterval(t);
  }, [fetchCode, onCode, onFail, disabled]);

  // An old code past its end must not stay on screen (staff would get CHECKIN_CODE_EXPIRED).
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 5_000);
    return () => window.clearInterval(t);
  }, []);
  const expired = !!code && Date.parse(code.expiresAt) <= now;

  return (
    <Page>
      <div className="flex min-h-[80vh] flex-col items-center justify-center gap-4 text-center">
        {society && <p className="text-[22px] font-bold">{society}</p>}
        <h1 className="text-[28px] font-extrabold tracking-tight">Staff self check-in</h1>
        {disabled ? (
          <Alert tone="info">{error}</Alert>
        ) : code && !expired ? (
          <>
            <BigQr value={code.payload} />
            <p className="text-[15px] text-muted">
              Scan this in the staff app to check in or out. The code changes every minute.
            </p>
          </>
        ) : (
          <div
            role="img"
            aria-label="Loading the code"
            className="aspect-square w-full max-w-[420px] animate-pulse rounded-3xl bg-white/70"
          />
        )}
        {error && !disabled && (
          <div className="flex flex-col items-center gap-2">
            <Alert tone="bad">{error}</Alert>
            <Button size="sm" variant="glass" onClick={() => void fetchCode()}>
              Try again
            </Button>
          </div>
        )}
        <Link href={GATE_STAFF_PATH} className={buttonClasses('ghost', 'sm')}>
          Back to Staff and help
        </Link>
      </div>
    </Page>
  );
}
