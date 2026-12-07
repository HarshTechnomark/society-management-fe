'use client';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { useVendorsCaps } from '../hooks';
import { ImportReadingsDialog } from './ImportReadingsDialog';
import { MetersPanel } from './MetersPanel';
import { ReadingsPanel } from './ReadingsPanel';
import { RouteGrid } from './RouteGrid';

type View = 'meters' | 'enter' | 'readings';

/**
 * Admin › Assets › Meters (spec 11 S13, 8.8, 8.9): the meters table and drawer, the "Enter readings" route grid,
 * the readings list with approval and corrections, and "Import CSV" with a dry run. `?open=<meterId>` opens a meter.
 * Gated by either BR-21-60 key (the shell shows the tab); writes need `vendors.assets.create` / `.edit`.
 */
export function MetersTab() {
  const caps = useVendorsCaps();
  const params = useSearchParams();
  const openRaw = Number(params?.get('open'));
  const openId = Number.isInteger(openRaw) && openRaw > 0 ? openRaw : null;
  const [view, setView] = useState<View>('meters');
  const [importing, setImporting] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const views: { key: View; label: string }[] = [
    { key: 'meters', label: 'Meters' },
    ...(caps.meters.create ? [{ key: 'enter' as const, label: 'Enter readings' }] : []),
    { key: 'readings', label: 'Readings' },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Segments label="Meters view" value={view} onChange={setView} options={views} />
        {caps.meters.import && (
          <Button size="sm" variant="glass" onClick={() => setImporting(true)}>
            Import CSV
          </Button>
        )}
      </div>
      {view === 'meters' && <MetersPanel caps={caps} openId={openId} />}
      {view === 'enter' && caps.meters.create && <RouteGrid onSaved={() => setRefresh(n => n + 1)} />}
      {view === 'readings' && <ReadingsPanel caps={caps} refreshKey={refresh} />}
      {importing && (
        <ImportReadingsDialog
          onClose={() => setImporting(false)}
          onDone={() => {
            setImporting(false);
            setRefresh(n => n + 1);
            setView('readings');
          }}
        />
      )}
    </div>
  );
}
