'use client';
/**
 * Base list used by the module 26 skeleton screens: loading (skeleton cards), error (`PageError` with requestId and
 * Retry), empty (one line + one action) and the rows. The parts replace the row rendering with their own cards; the
 * states stay. `poll` refreshes every 30 s while the page is visible (no socket client yet).
 */
import type { ReactNode } from 'react';
import { Empty, PageError, Skeleton } from '@/components/resident/states/States';
import { useLoad } from '@/hooks/useLoad';
import { ApiError } from '@/lib/apiClient';
import { useCommunityPolling } from '../hooks';

export function AreaList<T>({
  load,
  loadKey = null,
  empty,
  emptyText,
  emptyAction,
  render,
  poll = false,
}: {
  load: () => Promise<{ items: T[] }>;
  loadKey?: unknown;
  empty: string;
  emptyText?: string;
  emptyAction?: ReactNode;
  render: (item: T) => ReactNode;
  poll?: boolean;
}) {
  const { data, loading, error, reload } = useLoad(load, loadKey);
  useCommunityPolling(reload, poll && !!data);
  if (error) return <PageError error={error} onRetry={reload} />;
  if (loading && !data) return <Skeleton lines={4} card />;
  if (!data || data.items.length === 0) return <Empty title={empty} text={emptyText} action={emptyAction} />;
  return (
    <ul className="flex flex-col gap-3" data-testid="community-list">
      {data.items.map((item, i) => (
        <li key={i}>{render(item)}</li>
      ))}
    </ul>
  );
}

/** Loading / error / content for one item (detail screens). */
export function ItemLoader<T>({
  load,
  loadKey,
  children,
  notFound,
}: {
  load: () => Promise<T>;
  loadKey: unknown;
  children: (item: T, reload: () => void) => ReactNode;
  /** Shown instead of the generic page error on a 404 (the item is gone or the caller may not see it). */
  notFound?: ReactNode;
}) {
  const { data, loading, error, reload } = useLoad(load, loadKey);
  if (error && notFound && error instanceof ApiError && error.status === 404) return <>{notFound}</>;
  if (error) return <PageError error={error} onRetry={reload} />;
  if (loading || !data) return <Skeleton lines={6} card />;
  return <>{children(data, reload)}</>;
}
