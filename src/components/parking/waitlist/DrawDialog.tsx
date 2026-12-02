'use client';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { ErrorState } from '@/components/common/ErrorState';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { useMe } from '@/lib/auth';
import { parkingWaitlistService as svc } from '@/services/parking.me';
import type { Draw } from '@/types/parking.me';
import { DrawResult } from './DrawResult';
import { parkingError } from './format';

/**
 * Admin View result (8.17) with Confirm / Reject for a PENDING draw (BR-19-58): a second person with
 * `parking.slots.approve` confirms after step-up (the API client opens the step-up dialog on `401 REAUTH_REQUIRED`).
 */
export function DrawDialog({
  drawKey,
  initial,
  canDecide,
  onClose,
  onChanged,
}: {
  drawKey: string;
  /** The draw just run (skips the first load). */
  initial?: Draw | null;
  /** `parking.slots.approve` and the feature in the plan (not read-only). */
  canDecide: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const { me } = useMe();
  const [fresh, setFresh] = useState<Draw | null>(initial ?? null);
  const load = useLoad(() => (initial ? Promise.resolve(initial) : svc.draw(drawKey)), drawKey);
  const draw = fresh ?? load.data;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const pending = draw?.drawStatus === 'PENDING';
  const ranByMe = !!draw?.drawnBy && !!me && draw.drawnBy.id === me.user.id;

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      const d = await svc.confirmDraw(drawKey);
      setFresh(d);
      toast.show(`Lottery ${d.drawRef} confirmed. The winning flats have their offers.`);
      onChanged();
    } catch (e) {
      setError(parkingError(e));
    } finally {
      setBusy(false);
    }
  };
  const reject = async (reason: string) => {
    try {
      const d = await svc.rejectDraw(drawKey, reason);
      setFresh(d);
      setRejecting(false);
      toast.show(`Lottery ${d.drawRef} rejected. Every flat stays in the queue.`);
      onChanged();
    } catch (e) {
      setRejecting(false);
      setError(parkingError(e));
    }
  };

  return (
    <>
      <Modal
        open
        wide
        onClose={onClose}
        title="Lottery result"
        footer={
          <>
            <Button variant="glass" onClick={onClose}>
              Close
            </Button>
            {pending && canDecide && (
              <>
                <Button variant="danger-soft" onClick={() => setRejecting(true)} disabled={busy}>
                  Reject draw
                </Button>
                <Button onClick={() => void confirm()} loading={busy} disabled={ranByMe}>
                  Confirm draw
                </Button>
              </>
            )}
          </>
        }
      >
        {load.loading && !draw ? (
          <div className="skeleton h-48 w-full" />
        ) : !draw ? (
          <ErrorState error={load.error} action={<Button onClick={load.reload}>Retry</Button>} />
        ) : (
          <>
            {pending && (
              <Alert tone="warn" className="mb-3">
                {ranByMe
                  ? 'You ran this lottery. Another committee member must confirm or reject it.'
                  : canDecide
                    ? 'Check the seed and the slots, then confirm. Confirming offers the slots to the winning flats; you will be asked to confirm it is you.'
                    : 'Waiting for a committee member to confirm or reject it.'}
              </Alert>
            )}
            <DrawResult draw={draw} />
          </>
        )}
        {error && (
          <Alert tone="bad" className="mt-3">
            {error}
          </Alert>
        )}
      </Modal>
      <ConfirmReason
        open={rejecting}
        title="Reject this lottery"
        description="Every flat stays in the queue and is told the draw was rejected. You can run it again."
        confirmLabel="Reject draw"
        maxLength={300}
        onCancel={() => setRejecting(false)}
        onConfirm={reject}
      />
    </>
  );
}
