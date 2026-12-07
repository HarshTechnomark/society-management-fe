'use client';
import { EmptyState } from '@/components/common/EmptyState';

/**
 * Stand-in for a module 23 screen that a screen part has not built yet. Each placeholder file is replaced whole by
 * its part (see `README.md`, owner letter in `part`), keeping the export name and props.
 */
export function DocumentsPlaceholder({ title, spec, part }: { title: string; spec: string; part: string }) {
  return (
    <div data-testid="documents-placeholder" data-part={part}>
      <EmptyState title={title} text={`This screen (spec 23 ${spec}) is on its way.`} />
    </div>
  );
}
