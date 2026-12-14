'use client';
/**
 * Small pieces the marketplace, groups and lost and found screens share (added by part c): filter tabs, a confirm
 * dialog and a text dialog (bottom sheets on phones), `useCommunityAction` (busy flag, error text, write-blocked
 * handling: a `COMMUNITY_NO_UNIT` / role / ban error reloads `/community/config` so the frame banner shows) and the
 * expiry note ("Expires in 12 days").
 */
import { useCallback, useState, type ReactNode } from 'react';
import { Empty, PageError, Skeleton } from '@/components/resident/states/States';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Textarea } from '@/components/ui/Textarea';
import { cx } from '@/components/ui/cx';
import { useT } from '@/lib/i18n';
import { communityErrorText, isWriteBlocked } from '@/services/community/errors';
import { daysLeft, formatDate, societyToday } from '../format';
import { useLoad } from '@/hooks/useLoad';
import { loadCommunityConfig, useCommunityPolling } from '../hooks';

export { societyToday };
/** `YYYY-MM-DD` `days` before `iso` (a date). */
export function daysBefore(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

/** Runs one write at a time: `busy`, the error text, and the write-blocked handling of the README rules. */
export function useCommunityAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      if (isWriteBlocked(e)) void loadCommunityConfig(true);
      setError(communityErrorText(e));
      return undefined;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, setError, run };
}

export function ErrorLine({ error, className }: { error: string | null; className?: string }) {
  if (!error) return null;
  return (
    <Alert tone="bad" className={className}>
      {error}
    </Alert>
  );
}

/** Segmented tabs (filters). Buttons with `aria-pressed` so tests and screen readers see the choice. */
export function FilterTabs<K extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="-mx-1 overflow-x-auto">
      <div className="flex min-w-max gap-1.5 px-1">
        {tabs.map(tab => (
          <button
            key={tab.key}
            type="button"
            aria-pressed={tab.key === value}
            onClick={() => onChange(tab.key)}
            className={cx(
              'inline-flex min-h-[36px] items-center rounded-full px-3.5 text-[13.5px] font-semibold',
              tab.key === value ? 'bg-navy text-[#FDF8EE]' : 'glass hover:bg-white/80',
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** "Are you sure?" with the API error inside the dialog. `onConfirm` resolves true when done (closes). */
export function ConfirmDialog({
  open,
  title,
  text,
  confirmLabel,
  danger = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  text?: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<unknown>;
  onClose: () => void;
}) {
  const { t } = useT();
  const { busy, error, setError, run } = useCommunityAction();
  const close = () => {
    setError(null);
    onClose();
  };
  async function go() {
    let ok = false;
    await run(async () => {
      await onConfirm();
      ok = true;
    });
    if (ok) close();
  }
  return (
    <Modal
      open={open}
      onClose={close}
      title={title}
      description={text}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            {t('community.action.cancel')}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={busy} onClick={() => void go()}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <ErrorLine error={error} />
    </Modal>
  );
}

/** A dialog with one text box (claim message, join note, reject note, removal reason). */
export function TextDialog({
  open,
  title,
  description,
  label,
  hint,
  min = 0,
  max,
  confirmLabel,
  onSubmit,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  description?: string;
  label: string;
  hint?: string;
  /** 0 = optional. */
  min?: number;
  max: number;
  confirmLabel: string;
  onSubmit: (text: string) => Promise<unknown>;
  onClose: () => void;
  /** Extra controls under the text box (for example a checkbox). */
  children?: ReactNode;
}) {
  const { t } = useT();
  const [text, setText] = useState('');
  const { busy, error, setError, run } = useCommunityAction();
  const value = text.trim();
  const tooShort = value.length < min;
  const close = () => {
    setText('');
    setError(null);
    onClose();
  };
  async function go() {
    let ok = false;
    await run(async () => {
      await onSubmit(value);
      ok = true;
    });
    if (ok) close();
  }
  return (
    <Modal
      open={open}
      onClose={close}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            {t('community.action.cancel')}
          </Button>
          <Button loading={busy} disabled={tooShort} onClick={() => void go()}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <ErrorLine error={error} />
      <Textarea
        label={label}
        value={text}
        maxLength={max}
        rows={4}
        required={min > 0}
        hint={
          hint ?? (min > 0 ? t('community.c.lengthHint', { min, max }) : t('community.c.maxHint', { max }))
        }
        onChange={e => setText(e.target.value)}
      />
      {children}
    </Modal>
  );
}

/** "Expires in 12 days" / "Expires today" / "Expired on 9 Jan 2027"; nothing without a date. */
export function ExpiryNote({
  expiresAt,
  expired = false,
  className,
}: {
  expiresAt: string | null;
  expired?: boolean;
  className?: string;
}) {
  const { t } = useT();
  const days = daysLeft(expiresAt);
  if (days === null) return null;
  const text = expired
    ? t('community.c.expiredOn', { date: formatDate(expiresAt) })
    : days === 0
      ? t('community.c.expiresToday')
      : t('community.c.expiresIn', { count: days });
  return (
    <span className={cx('text-[12.5px] text-muted', className)} data-testid="expiry-note">
      {text}
    </span>
  );
}

/**
 * Loading / error / empty / items of a list, as a column or a card grid (2 columns on phones, 3 on desktop). Polls every
 * 30 s while open (no socket client yet). `loadKey` reloads on a filter change.
 */
export function CardList<T extends { id: number }>({
  load,
  loadKey,
  empty,
  emptyText,
  emptyAction,
  render,
  grid = false,
  poll = true,
}: {
  load: () => Promise<{ items: T[]; total?: number }>;
  loadKey: unknown;
  empty: string;
  emptyText?: string;
  emptyAction?: ReactNode;
  render: (item: T) => ReactNode;
  grid?: boolean;
  poll?: boolean;
}) {
  const { data, loading, error, reload } = useLoad(load, loadKey);
  useCommunityPolling(reload, poll && !!data);
  if (error) return <PageError error={error} onRetry={reload} />;
  if (loading && !data) return <Skeleton lines={4} card />;
  if (!data || data.items.length === 0) return <Empty title={empty} text={emptyText} action={emptyAction} />;
  return (
    <ul
      data-testid="community-list"
      className={cx(grid ? 'grid grid-cols-2 gap-3 min-[900px]:grid-cols-3' : 'flex flex-col gap-3')}
    >
      {data.items.map(item => (
        <li key={item.id} className="min-w-0">
          {render(item)}
        </li>
      ))}
    </ul>
  );
}

/**
 * One item for a detail screen: the loaded answer, replaced by the DTO a write returned (`setItem`) until the next
 * load (reload or 30 s poll) brings a newer answer.
 */
export function useLoadedItem<T>(fn: () => Promise<T>, key: unknown) {
  const { data, error, reload } = useLoad(fn, key);
  const [local, setLocal] = useState<{ from: T | null; item: T } | null>(null);
  const item = local && local.from === data ? local.item : data;
  const setItem = useCallback((next: T) => setLocal({ from: data, item: next }), [data]);
  return { item, setItem, error, reload, loaded: data };
}
