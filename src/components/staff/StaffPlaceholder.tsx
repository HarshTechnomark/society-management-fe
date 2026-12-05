'use client';
import { EmptyState } from '@/components/common/EmptyState';

/**
 * Stand-in for a module 20 screen that a screen part has not built yet. Each placeholder file under
 * `admin/`, `resident/`, `gate/` and `work/` is replaced whole by its part (see `README.md`).
 */
export function StaffPlaceholder({ title, spec }: { title: string; spec: string }) {
  return (
    <div data-testid="staff-placeholder">
      <EmptyState title={title} text={`This screen (spec 20 ${spec}) is on its way.`} />
    </div>
  );
}
