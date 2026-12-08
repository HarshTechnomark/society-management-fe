import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { ReportsPlanGate } from '@/components/reports/ReportsPlanGate';
import { reportKeyOf } from '@/components/reports/keys';
import { ReportViewerScreen } from '@/components/reports/viewer/ReportViewerScreen';

export const metadata = { title: 'Report' };

/**
 * Spec 11.3 report viewer. A malformed key is a 404 without a call; the report's own set key, source feature and
 * `requires` are checked by the API (402 / 403 / 404 REPORT_NOT_FOUND), and the viewer shows those states.
 */
export default async function Page({ params }: { params: Promise<{ reportKey: string }> }) {
  const key = reportKeyOf((await params).reportKey);
  if (!key) notFound();
  return (
    <ReportsPlanGate title="Reports">
      <Suspense>
        <ReportViewerScreen reportKey={key} />
      </Suspense>
    </ReportsPlanGate>
  );
}
