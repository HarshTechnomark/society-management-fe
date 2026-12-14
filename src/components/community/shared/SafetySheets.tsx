'use client';
/**
 * Spec 11.2 report and block sheets. Report: reason radio list and an optional note (500); after sending the item
 * disappears from the list (`onDone`) with the toast "Thanks, we will review it". Block: a confirm with the spec text;
 * the other person is not told. Both are bottom sheets on phones (Modal) and use the module 26 error texts.
 */
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { useT, type MessageKey } from '@/lib/i18n';
import { communityErrorText } from '@/services/community/errors';
import { safetyService } from '@/services/community/feed.service';
import { REPORT_REASONS, type ReportReason, type ReportTargetType } from '@/types/community';

export const REPORT_NOTE_MAX = 500;

export function ReportSheet({
  open,
  onClose,
  targetType,
  targetId,
  unitId,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  targetType: ReportTargetType;
  targetId: number;
  unitId?: number;
  /** Called after a successful report (or "already reported"): hide the item from the list. */
  onDone?: () => void;
}) {
  const { t } = useT();
  const toast = useToast();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setReason(null);
    setDetails('');
    setError(null);
    onClose();
  };

  async function send() {
    if (!reason) return;
    setBusy(true);
    setError(null);
    try {
      await safetyService.report({
        targetType,
        targetId,
        reasonCode: reason,
        ...(details.trim() ? { details: details.trim() } : {}),
        ...(unitId ? { unitId } : {}),
      });
      toast.show(t('community.report.thanks'), 'success');
      onDone?.();
      close();
    } catch (e) {
      // a second report on the same item: treat as done (the list hides it anyway, BR-26-8)
      if ((e as { code?: string }).code === 'COMMUNITY_ALREADY_REPORTED') {
        toast.show(t('community.err.COMMUNITY_ALREADY_REPORTED'), 'warning');
        onDone?.();
        close();
      } else setError(communityErrorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title={t('community.report.title')}
      description={t('community.report.lead')}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            {t('community.action.cancel')}
          </Button>
          <Button onClick={() => void send()} disabled={!reason} loading={busy}>
            {t('community.report.send')}
          </Button>
        </>
      }
    >
      <fieldset>
        <legend className="mb-2 text-[13px] font-semibold">{t('community.report.reason')}</legend>
        <div className="flex flex-col gap-1.5" role="radiogroup">
          {REPORT_REASONS.map(r => (
            <label key={r} className="flex min-h-[40px] cursor-pointer items-center gap-2.5 text-[14px]">
              <input
                type="radio"
                name="report-reason"
                value={r}
                checked={reason === r}
                onChange={() => setReason(r)}
              />
              {t(`community.reason.${r}` as MessageKey)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-3">
        <Textarea
          label={t('community.report.note')}
          hint={t('community.report.noteHint', { max: REPORT_NOTE_MAX })}
          maxLength={REPORT_NOTE_MAX}
          value={details}
          onChange={e => setDetails(e.target.value)}
        />
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[13px] font-medium text-bad">
          {error}
        </p>
      )}
    </Modal>
  );
}

export function BlockSheet({
  open,
  onClose,
  userId,
  name,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  userId: number;
  name: string;
  /** Called after the block: hide the person's content from the list (BR-26-7). */
  onDone?: () => void;
}) {
  const { t } = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function block() {
    setBusy(true);
    setError(null);
    try {
      await safetyService.block(userId);
      toast.show(t('community.block.done', { name }), 'success');
      onDone?.();
      onClose();
    } catch (e) {
      setError(communityErrorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('community.block.title', { name })}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('community.action.cancel')}
          </Button>
          <Button variant="danger" onClick={() => void block()} loading={busy}>
            {t('community.block.confirm')}
          </Button>
        </>
      }
    >
      <p className="text-[14px]">{t('community.block.text')}</p>
      {error && (
        <p role="alert" className="mt-2 text-[13px] font-medium text-bad">
          {error}
        </p>
      )}
    </Modal>
  );
}
