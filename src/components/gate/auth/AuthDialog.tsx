'use client';
/**
 * A modal card for the sign-in flows (takeover question, society change, End shift, SOS). Focus moves into it and
 * stays there (Tab cycles, BR-27-63); Escape calls `onCancel` when given.
 */
import { useEffect, useRef, type ReactNode } from 'react';

export function AuthDialog({
  title,
  children,
  onCancel,
  testId,
  tone = 'info',
}: {
  title: string;
  children: ReactNode;
  onCancel?: () => void;
  testId?: string;
  tone?: 'info' | 'bad';
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const focusables = () =>
      Array.from(
        el.querySelectorAll<HTMLElement>('button:not([disabled]), input, textarea, a[href], [tabindex="0"]'),
      );
    focusables()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onCancel) {
        e.preventDefault();
        onCancel();
      }
      if (e.key !== 'Tab') return;
      const list = focusables();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    el.addEventListener('keydown', onKey);
    return () => el.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={testId ? `${testId}-title` : undefined}
        data-testid={testId}
        className={`max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-3xl border-[length:var(--g-border-w)] bg-[var(--g-surface)] p-6 ${
          tone === 'bad' ? 'border-[var(--g-bad)]' : 'border-[var(--g-line)]'
        }`}
      >
        <h2 id={testId ? `${testId}-title` : undefined} className="text-[1.5rem] font-bold">
          {title}
        </h2>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}
