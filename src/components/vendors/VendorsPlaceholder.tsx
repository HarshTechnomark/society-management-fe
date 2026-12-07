'use client';
import { EmptyState } from '@/components/common/EmptyState';

/**
 * Stand-in for a module 21 screen that a screen part has not built yet. Each placeholder file is replaced whole by
 * its part (see `README.md`), keeping the export name and props.
 */
export function VendorsPlaceholder({ title, spec }: { title: string; spec: string }) {
  return (
    <div data-testid="vendors-placeholder">
      <EmptyState title={title} text={`This screen (spec 21 ${spec}) is on its way.`} />
    </div>
  );
}
