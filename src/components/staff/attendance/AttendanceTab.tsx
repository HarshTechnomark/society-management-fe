'use client';
import { useState } from 'react';
import { Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { useStaffCaps } from '../hooks';
import { monthIST } from '../roster/time';
import { ExportAttendanceDialog } from './ExportAttendanceDialog';
import { SummaryPanel } from './SummaryPanel';
import { VisitsPanel } from './VisitsPanel';

type View = 'summary' | 'visits';

/**
 * Admin › Staff › Attendance (spec 11.1, 8.17): month picker with the monthly summary; toggle to the visits
 * register (date range, filters, missing exits amber) with Add visit, Correct, Void; Export (CSV or XLSX).
 */
export function AttendanceTab() {
  const caps = useStaffCaps();
  const [view, setView] = useState<View>('summary');
  const [month, setMonth] = useState(monthIST());
  const [exporting, setExporting] = useState(false);

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Segments
          label="Attendance view"
          value={view}
          onChange={setView}
          options={[
            { key: 'summary', label: 'Monthly summary' },
            { key: 'visits', label: 'Visits register' },
          ]}
        />
        {caps.attendance.export && (
          <Button size="sm" variant="glass" onClick={() => setExporting(true)}>
            Export
          </Button>
        )}
      </div>
      {view === 'summary' ? (
        <SummaryPanel month={month} onMonth={setMonth} />
      ) : (
        <VisitsPanel canEdit={caps.attendance.edit} />
      )}
      <ExportAttendanceDialog open={exporting} month={month} onClose={() => setExporting(false)} />
    </div>
  );
}
