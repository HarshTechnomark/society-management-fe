'use client';
/** The "not in your plan" dialog of `PaymentRequiredPrompt` (a lazy chunk, loaded on the first 402). */
import { Modal } from '@/components/ui/Modal';
import { Button, buttonClasses } from '@/components/ui/Button';
import { SUBSCRIPTION_PATH, type PlanLock } from './planLock';

export function PaymentRequiredModal({
  lock,
  upgrade,
  onClose,
}: {
  lock: PlanLock;
  upgrade: boolean;
  onClose: () => void;
}) {
  return (
    <Modal
      open
      onClose={onClose}
      title={lock.title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          {upgrade && (
            <a href={SUBSCRIPTION_PATH} className={buttonClasses('primary')}>
              See plans
            </a>
          )}
        </>
      }
    >
      <p className="text-[14px]">{lock.text}</p>
    </Modal>
  );
}
