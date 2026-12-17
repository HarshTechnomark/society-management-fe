'use client';
/**
 * "Report incident" for a failure-queue item (spec 27 5.9, BR-27-53): the engine's `incidentOffer(view)` gives the
 * prefilled body; the button hands it to the Incident screen (memory only) and opens it for the guard to check and
 * send. Hidden when nothing is offered or the plan has no incident reports. For the 27.7 Failure Queue.
 */
import { useGateNavigate } from '@/lib/gate/navigation';
import { incidentOffer } from '@/lib/gate/engine/pure';
import type { OutboxView } from '@/lib/gate/engine.types';
import { useT } from '@/lib/i18n';
import { useFeature } from '@/components/gate/home/hooks';
import { incidentDraft } from './incident';

export const INCIDENT_PATH = '/gate/incident';

export function IncidentOfferButton({ view, unitLabel }: { view: OutboxView; unitLabel?: string | null }) {
  const { t } = useT();
  const go = useGateNavigate();
  const feature = useFeature('incidents');
  const body = incidentOffer(view, unitLabel);
  if (!body || feature === false) return null;
  return (
    <button
      type="button"
      className="g-btn"
      onClick={() => {
        incidentDraft.set(body);
        go(INCIDENT_PATH);
      }}
    >
      ⚠ {t('gate.safety.incident.report')}
    </button>
  );
}
