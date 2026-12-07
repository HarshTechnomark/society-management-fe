'use client';
import { EmptyState } from '@/components/common/EmptyState';

/**
 * Stand-in for a module 22 screen that a screen part has not built yet. Each placeholder file is replaced whole by
 * its part (see `README.md`), keeping the export name and props.
 */
export function GovernancePlaceholder({ title, spec }: { title: string; spec: string }) {
  return (
    <div data-testid="governance-placeholder">
      <EmptyState title={title} text={`This screen (spec 22 ${spec}) is on its way.`} />
    </div>
  );
}
