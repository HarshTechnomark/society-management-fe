'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Tabs } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { useReportsCaps, type ReportsCaps } from '../hooks';
import { REPORTS_ROUTES, type HubTab } from '../keys';
import { CommitteePackDrawer } from '../pack/CommitteePackDrawer';
import { ExportJobsList } from '../exports/ExportJobsList';
import { SavedReportsTab } from '../saved/SavedReportsTab';
import { SchedulesTab } from '../schedules/SchedulesTab';
import { CatalogueTab } from './CatalogueTab';
import { ReportsOverview } from './ReportsOverview';

type TabKey = HubTab | 'checks';

/** Spec 11.2 tabs in order; Saved and Scheduled are Premium, Checks opens its own route. */
export const HUB_TAB_LIST: { key: TabKey; label: string; show: (c: ReportsCaps) => boolean }[] = [
  { key: 'reports', label: 'Reports', show: () => true },
  { key: 'saved', label: 'Saved', show: c => c.saved.read },
  { key: 'scheduled', label: 'Scheduled', show: c => c.schedules.read },
  { key: 'checks', label: 'Checks', show: c => c.checks.read },
];

/** Hub address of a tab (Checks has its own route). */
export const hubTabHref = (k: TabKey) =>
  k === 'checks'
    ? REPORTS_ROUTES.checks
    : k === 'reports'
      ? REPORTS_ROUTES.hub
      : `${REPORTS_ROUTES.hub}?tab=${k}`;

/** The hub tab bar on a page of its own (Checks): every other tab navigates back to the hub. */
export function HubTabs({ value }: { value: TabKey }) {
  const caps = useReportsCaps();
  const router = useRouter();
  const tabs = HUB_TAB_LIST.filter(t => t.show(caps));
  if (tabs.length < 2) return null;
  return (
    <Tabs
      label="Reports"
      tabs={tabs.map(({ key, label }) => ({ key, label }))}
      value={value}
      onChange={k => k !== value && router.push(hubTabHref(k))}
    />
  );
}

/**
 * SHARED (base) shell of `/admin/reports` (spec 11.2): header with "Committee pack" (Premium, part d drawer), tabs
 * Reports (part b overview + catalogue, part c "My exports" with `?export=<jobId>`), Saved and Scheduled (part c),
 * Checks (part d route). `?tab=saved|scheduled` opens a tab (also when the address changes while the hub is open, e.g.
 * from the bell); `?pack=1` opens the committee pack drawer only for members who see the "Committee pack" button.
 * Parts change this file additively only.
 */
export function ReportsHubScreen() {
  const caps = useReportsCaps();
  const params = useSearchParams();
  const router = useRouter();
  const tabs = HUB_TAB_LIST.filter(t => t.show(caps));
  const asked = (params?.get('tab') ?? null) as TabKey | null;
  // A tab picked here wins until the address asks for another one.
  const [picked, setPicked] = useState<{ asked: TabKey | null; key: TabKey } | null>(null);
  const want = picked && picked.asked === asked ? picked.key : asked;
  const tab = tabs.find(t => t.key !== 'checks' && t.key === want)?.key ?? 'reports';
  const [packAsked, setPack] = useState(params?.get('pack') === '1');
  const pack = packAsked && caps.pack.read;
  const exportId = params?.get('export') ?? null;

  const choose = (k: TabKey) => {
    if (k === 'checks') return router.push(REPORTS_ROUTES.checks);
    setPicked({ asked, key: k });
    // Keep the address in step, so a later link to `?tab=…` (bell, back button) opens its tab again.
    router.replace(hubTabHref(k), { scroll: false });
  };
  return (
    <Page>
      <PageHead
        title="Reports"
        sub="Finance, operations and security reports with exports, saved views and schedules."
        actions={
          caps.pack.read ? (
            <Button variant="glass" size="sm" onClick={() => setPack(true)}>
              Committee pack
            </Button>
          ) : null
        }
      />
      <Card>
        {tabs.length > 1 && (
          <Tabs
            label="Reports"
            tabs={tabs.map(({ key, label }) => ({ key, label }))}
            value={tab}
            onChange={choose}
          />
        )}
        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
          {tab === 'reports' && (
            <>
              <ReportsOverview />
              <CatalogueTab onCommitteePack={caps.pack.read ? () => setPack(true) : undefined} />
              {caps.exports.read && <ExportJobsList openJobId={exportId} />}
            </>
          )}
          {tab === 'saved' && <SavedReportsTab />}
          {tab === 'scheduled' && <SchedulesTab />}
        </div>
      </Card>
      <CommitteePackDrawer open={pack} onClose={() => setPack(false)} />
    </Page>
  );
}
