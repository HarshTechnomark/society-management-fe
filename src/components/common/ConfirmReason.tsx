'use client';
import { useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Button, type ButtonVariant } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface Props {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel?: string;
  variant?: ButtonVariant;
  minLength?: number;
  /** Keep the confirm button disabled until the reason has `minLength` characters. Off by default. */
  disableUntilValid?: boolean;
  /** The server's maximum length; when given the field stops there, shows the limit and checks it. Off by default. */
  maxLength?: number;
  /** The field label; default "Reason" (or "Reason (optional)" with `minLength` 0). */
  label?: string;
  onCancel: () => void;
  onConfirm: (reason: string) => Promise<void> | void;
}

/** A modal that needs a reason (at least 5 characters) before an audited action runs. */
export function ConfirmReason({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  variant = 'danger',
  minLength = 5,
  disableUntilValid = false,
  maxLength,
  label,
  onCancel,
  onConfirm,
}: Props) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const trimmed = reason.trim();
  const tooLong = maxLength !== undefined && trimmed.length > maxLength;
  const invalid = trimmed.length < minLength || tooLong;
  const error = !touched
    ? null
    : trimmed.length < minLength
      ? `Enter at least ${minLength} characters.`
      : tooLong
        ? `Use at most ${maxLength} characters.`
        : null;

  const submit = async () => {
    setTouched(true);
    if (invalid) return;
    setBusy(true);
    try {
      await onConfirm(trimmed);
      setReason('');
      setTouched(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant={variant} loading={busy} disabled={disableUntilValid && invalid} onClick={submit}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <Input
        label={label ?? (minLength > 0 ? 'Reason' : 'Reason (optional)')}
        value={reason}
        onChange={e => setReason(e.target.value)}
        onBlur={() => setTouched(true)}
        error={error}
        {...(maxLength !== undefined
          ? {
              maxLength,
              hint:
                minLength > 0
                  ? `${minLength} to ${maxLength} characters (${trimmed.length}/${maxLength}).`
                  : `Up to ${maxLength} characters (${trimmed.length}/${maxLength}).`,
            }
          : {})}
        required={minLength > 0}
      />
    </Modal>
  );
}
