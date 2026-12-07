'use client';
/**
 * Module 23 part FE-c pieces shared by the register screens (members, share certificates, nominations, My
 * membership): the load state (skeleton, plan card, error with `requestId`, empty), an action runner with busy /
 * error / stale state, society-time date labels, the statutory note (spec 11.4), the download opener and the
 * residents-of-a-flat reader (module 09 `GET /residents?unitId=`, BE README section 5).
 */
import { useCallback, useState, type ReactNode } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import type { Loaded } from '@/hooks/useLoad';
import { useLoad } from '@/hooks/useLoad';
import { residentsService } from '@/services/residents.service';
import type { DownloadUrl, MemberClass } from '@/types/documents';
import type { Relation } from '@/types/residents';
import { STATUTORY_NOTE, documentsError, isPlanError, isStale, plainDocumentsError } from '../format';

const TZ = 'Asia/Kolkata';

/** "12 Nov 2026" from `YYYY-MM-DD` or an instant, in society time. */
export function dayText(v: string | null | undefined): string {
  if (!v) return '-';
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T00:00:00+05:30` : v);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: TZ,
  }).format(d);
}
/** "12 Nov 2026, 11:00 am" in society time. */
export function whenText(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: TZ,
  }).format(d);
}

/** Spec 11.4: every statutory register screen shows this note. */
export function StatutoryNote() {
  return (
    <p className="mb-4 text-[13px] text-muted" data-testid="statutory-note">
      {STATUTORY_NOTE}
    </p>
  );
}

/** Skeleton rows, the plan card on a 402, the error with its `requestId`, an empty state or the content. */
export function RegLoad<T>({
  load,
  feature = 'Registers',
  empty,
  isEmpty,
  rows = 3,
  children,
}: {
  load: Loaded<T | null>;
  feature?: string;
  empty?: { title: string; text?: string; action?: ReactNode };
  isEmpty?: (data: T) => boolean;
  rows?: number;
  children: (data: T) => ReactNode;
}) {
  if (load.error != null) {
    if (isPlanError(load.error)) return <PlanLocked title={feature} />;
    return (
      <ErrorState
        error={plainDocumentsError(load.error)}
        action={
          <Button size="sm" onClick={load.reload}>
            Try again
          </Button>
        }
      />
    );
  }
  if (load.loading || load.data === null)
    return (
      <div aria-busy="true" aria-label="Loading">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="skeleton mb-2 h-12 w-full" data-testid="skeleton-row" />
        ))}
      </div>
    );
  const data = load.data as T;
  if (empty && isEmpty?.(data)) return <EmptyState {...empty} />;
  return <>{children(data)}</>;
}

/**
 * Runs screen actions: one busy key at a time, the error in plain words (section 12), `409 STALE_VERSION` as a
 * reload banner. Step-up (`401 REAUTH_REQUIRED`) is answered by the API client before the call settles. `run`
 * resolves true when the call worked.
 */
export function useRegActions(reload: () => void) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const run = useCallback(
    async (key: string, fn: () => Promise<unknown>, done?: string) => {
      setBusy(key);
      setError(null);
      try {
        await fn();
        if (done) toast.show(done);
        reload();
        return true;
      } catch (e) {
        if (isStale(e)) setStale(true);
        else setError(documentsError(e));
        return false;
      } finally {
        setBusy(null);
      }
    },
    [reload, toast],
  );
  return {
    busy,
    run,
    banner: (
      <>
        {stale && (
          <div className="mb-3">
            <Alert tone="warn">
              Someone else changed this just now.{' '}
              <button
                type="button"
                className="font-semibold underline"
                onClick={() => (setStale(false), reload())}
              >
                Reload
              </button>
            </Alert>
          </div>
        )}
        {error && (
          <div className="mb-3" data-testid="register-action-error">
            <Alert tone="bad">{error}</Alert>
          </div>
        )}
      </>
    ),
  };
}

/** Opens a signed download URL (`{ url }` of `…/download-url`) in a new tab. */
export async function openDownload(get: () => Promise<DownloadUrl>) {
  const r = await get();
  if (r.url) window.open(r.url, '_blank', 'noopener');
}

/** Rupees typed in a form → paise; blank → undefined; anything else → NaN (the form says so). */
export function paiseOf(v: string): number | undefined {
  const t = v.trim();
  if (!t) return undefined;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return NaN;
  return Math.round(Number(t) * 100);
}
/** Whole number typed in a form; blank → undefined; anything else → NaN. */
export function intOf(v: string): number | undefined {
  const t = v.trim();
  if (!t) return undefined;
  return /^\d+$/.test(t) ? Number(t) : NaN;
}

export interface UnitResident {
  id: number;
  name: string;
  relation: Relation;
}
/** The link each member class needs (BR-23-32): ORDINARY / JOINT an owner or co-owner, NOMINAL a tenant. */
export const CLASS_RELATIONS: Record<MemberClass, Relation[]> = {
  ORDINARY: ['OWNER', 'CO_OWNER'],
  JOINT: ['OWNER', 'CO_OWNER'],
  NOMINAL: ['TENANT'],
};
/** Active residents linked to the flat (module 09), with their link to it; nothing without a flat. */
export function useUnitResidents(unitId: number | null) {
  return useLoad<UnitResident[] | null>(
    () =>
      unitId
        ? residentsService.residents({ unitId, status: 'ACTIVE', limit: 100 }).then(r =>
            r.items.flatMap(p => {
              const link = (p.links ?? []).find(l => l.unitId === unitId && !l.toDate);
              return link ? [{ id: p.id, name: p.name, relation: link.relation }] : [];
            }),
          )
        : Promise.resolve(null),
    `unit-residents-${unitId}`,
  );
}
