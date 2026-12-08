'use client';
import { EmptyState } from '@/components/common/EmptyState';

/**
 * Stand-in for a module 24 screen or screen piece that a part has not built yet. Each placeholder file is replaced
 * whole by its part (see `README.md`, owner letter in `part`), keeping the export name and props. `inline` renders a
 * small marker for pieces that sit inside another screen (a tile, a menu button, a drawer).
 */
export function ReportsPlaceholder({
  title,
  spec,
  part,
  inline = false,
}: {
  title: string;
  spec: string;
  part: 'a' | 'b' | 'c' | 'd';
  inline?: boolean;
}) {
  if (inline)
    return (
      <span data-testid="reports-placeholder" data-part={part} className="text-[13px] text-muted">
        {title}
      </span>
    );
  return (
    <div data-testid="reports-placeholder" data-part={part}>
      <EmptyState title={title} text={`This screen (spec 24 ${spec}) is on its way.`} />
    </div>
  );
}
