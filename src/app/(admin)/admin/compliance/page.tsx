import { ComplianceCalendarScreen } from '@/components/documents/compliance/ComplianceCalendarScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'Compliance calendar' };

/** Spec 11.1 Compliance › Calendar: month and list views, complete drawer (`?open=<occurrenceId>`). */
export default function Page() {
  return (
    <DocumentsPlanGate
      title="Compliance calendar"
      view={DOCUMENTS_PERMS.complianceView}
      feature={DOCUMENTS_FEATURE.complianceCalendar}
    >
      <ComplianceCalendarScreen />
    </DocumentsPlanGate>
  );
}
