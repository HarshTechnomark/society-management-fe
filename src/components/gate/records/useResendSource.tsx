'use client';
/**
 * "Edit and resubmit" opens the original screen prefilled (spec 27 BR-27-31): the Failure Queue links to
 * `<screen>?resend=<clientEventId>` (`resendHref`), and the screen reads the refused item here. Saving goes through
 * `useResubmit().record(..., resendOptions(source))`: a new event with new ids, the original `deviceRecordedAt`, and
 * the old item DISCARDED with the link. Only REJECTED items of the screen's own type are taken; anything else (already
 * discarded, another type) leaves the form empty.
 *
 * The query is read in a small Suspense child, so the rest of the screen stays in the prerendered page the service
 * worker caches (an offline tap opens it through `ignoreSearch`).
 */
import { Suspense, useCallback, useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { useGateEngine } from '@/lib/gate/GateProvider';
import { useT } from '@/lib/i18n';
import type { OutboxView } from '@/lib/gate/engine.types';
import type { OutboxItemType } from '@/types/gate';

export interface ResendSource {
  /** The refused item to prefill from, or null. */
  source: OutboxView | null;
  /** Render once inside the screen: reads `?resend=`. */
  probe: ReactNode;
  /** Call after saving: the form is no longer a resend. */
  done: () => void;
}

function ResendParam({ onValue }: { onValue: (cid: string | null) => void }) {
  const cid = useSearchParams()?.get('resend') ?? null;
  useEffect(() => onValue(cid), [cid, onValue]);
  return null;
}

export function useResendSource(type: OutboxItemType): ResendSource {
  const engine = useGateEngine();
  const [cid, setCid] = useState<string | null>(null);
  const [source, setSource] = useState<OutboxView | null>(null);
  useEffect(() => {
    if (!cid) return;
    let live = true;
    void engine
      .listOutbox({ status: ['REJECTED'] })
      .then(list => {
        if (live) setSource(list.find(i => i.clientEventId === cid && i.type === type) ?? null);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [engine, cid, type]);
  const onValue = useCallback((v: string | null) => setCid(v), []);
  const done = useCallback(() => {
    setSource(null);
    setCid(null);
  }, []);
  return {
    source,
    probe: (
      <Suspense fallback={null}>
        <ResendParam onValue={onValue} />
      </Suspense>
    ),
    done,
  };
}

/** Options for `useResubmit().record` while the form is a resend (BR-27-31, BR-27-22). */
export function resendOptions(source: OutboxView | null): { replaces?: string; deviceRecordedAt?: string } {
  return source ? { replaces: source.clientEventId, deviceRecordedAt: source.deviceRecordedAt } : {};
}

/** The line on a prefilled screen: this form corrects a refused entry. */
export function ResendNote({ source }: { source: OutboxView | null }) {
  const { t } = useT();
  if (!source) return null;
  return (
    <p role="status" className="g-tone-amber rounded-2xl p-3 font-semibold" data-testid="gate-resend-note">
      ✎ {t('gate.records.fail.resendNote')}
    </p>
  );
}
