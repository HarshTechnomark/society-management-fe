'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { usePolled } from '@/components/visitors/common';
import { domesticHelpService } from '@/services/staff.helps';
import { staffService } from '@/services/staff.people';
import { attendanceService } from '@/services/staff.roster';
import { ExportAttendanceDialog } from '../attendance/ExportAttendanceDialog';
import { AddHelpDialog } from '../helps/HelpDialogs';
import { useStaffCaps } from '../hooks';
import { StaffDrawer } from './StaffDrawer';
import { emitStaffChanged } from './staffEvents';
import { StaffFormDialog } from './StaffFormDialog';

/** How often the head refreshes its counts (the "live" pill; no realtime client yet). */
export const HEAD_REFRESH_MS = 30_000;

export interface HeadCounts {
  staff: number | null;
  helps: number | null;
  inside: number | null;
}

/** "12 staff · 30 helps · 7 inside now"; a count the member cannot read is left out. */
export function headLine(c: HeadCounts | null): string {
  if (!c) return 'Society staff, domestic help, roster, attendance and leave.';
  const parts = [
    c.staff != null ? `${c.staff} staff` : null,
    c.helps != null ? `${c.helps} ${c.helps === 1 ? 'help' : 'helps'}` : null,
    c.inside != null ? `${c.inside} inside now` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'Society staff, domestic help, roster, attendance and leave.';
}

type Open = 'STAFF' | 'HELP' | 'EXPORT' | null;

/**
 * The Staff page head (spec 11.1): "Staff", "`n` staff · `m` helps · `k` inside now" with a live pill; actions Export
 * attendance (`staff.attendance.export`, FE-C dialog), Add staff, Add help (FE-B dialog).
 */
export function StaffHead() {
  const caps = useStaffCaps();
  const router = useRouter();
  const [open, setOpen] = useState<Open>(null);
  const [drawer, setDrawer] = useState<number | null>(null);
  const [tick, setTick] = useState(0);
  const counts = usePolled<HeadCounts>(
    async () => {
      const quiet = <T,>(p: Promise<T>) => p.catch(() => null);
      const [staff, helps, inside] = await Promise.all([
        caps.staff.read
          ? quiet(staffService.list({ limit: 1 }).then(r => r.pagination?.total ?? r.items.length))
          : null,
        caps.help.read
          ? quiet(domesticHelpService.list({ limit: 1 }).then(r => r.pagination?.total ?? r.items.length))
          : null,
        caps.attendance.read
          ? quiet(attendanceService.inside().then(r => r.staff.length + r.help.length))
          : null,
      ]);
      return { staff, helps, inside };
    },
    `head-${tick}-${caps.staff.read}-${caps.help.read}-${caps.attendance.read}`,
    HEAD_REFRESH_MS,
  );
  const changed = () => {
    setTick(t => t + 1);
    emitStaffChanged();
  };

  return (
    <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[26px] font-bold tracking-tight max-[700px]:text-[22px]">Staff</h1>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-[14px] text-muted">
          <span data-testid="staff-head-counts">{headLine(counts.data)}</span>
          {counts.data && (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-[#e3f4ea] px-2 py-0.5 text-[12px] font-semibold text-[#14583a]"
              title="Counts refresh every 30 seconds"
            >
              <span aria-hidden="true" className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#1f8a52]" />
              Live
            </span>
          )}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {caps.attendance.export && (
          <Button variant="glass" onClick={() => setOpen('EXPORT')}>
            Export attendance
          </Button>
        )}
        {caps.help.create && (
          <Button variant="glass" onClick={() => setOpen('HELP')}>
            Add help
          </Button>
        )}
        {caps.staff.create && <Button onClick={() => setOpen('STAFF')}>Add staff</Button>}
      </div>
      {open === 'STAFF' && (
        <StaffFormDialog
          onClose={() => setOpen(null)}
          onDone={s => {
            setOpen(null);
            changed();
            setDrawer(s.id);
          }}
          onOpenOther={id => (setOpen(null), setDrawer(id))}
        />
      )}
      {open === 'HELP' && (
        <AddHelpDialog
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null);
            setTick(t => t + 1);
            router.replace('/admin/staff?tab=help');
          }}
          onOpenExisting={() => {
            setOpen(null);
            router.replace('/admin/staff?tab=help');
          }}
        />
      )}
      <ExportAttendanceDialog open={open === 'EXPORT'} onClose={() => setOpen(null)} />
      {drawer != null && (
        <StaffDrawer
          key={drawer}
          id={drawer}
          onClose={() => setDrawer(null)}
          onChanged={changed}
          onOpen={setDrawer}
        />
      )}
    </header>
  );
}
