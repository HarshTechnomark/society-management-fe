'use client';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { EmptyState } from '@/components/common/EmptyState';
import { Tabs } from '@/components/residents/common';
import { PERMISSIONS } from '@/constants/permissions';
import { useFeature } from '@/hooks/useFeature';
import { usePermission } from '@/hooks/usePermission';
import { CardsTab } from './CardsTab';
import { ConsoleSettingsTab } from './ConsoleSettingsTab';
import { DevicesTab } from './DevicesTab';
import { IncidentsTab } from './IncidentsTab';
import { KeysTab } from './KeysTab';
import { PatrolTab } from './PatrolTab';
import { RosterTab } from './RosterTab';
import { SosTab } from './SosTab';
import { SyncHealthTab } from './SyncHealthTab';

export type SecurityTab =
  'guards' | 'roster' | 'patrol' | 'incidents' | 'sos' | 'cards' | 'keys' | 'sync' | 'console';
const ALL: { key: SecurityTab; label: string; area: 'guards' | 'incidents' | 'cards' }[] = [
  { key: 'guards', label: 'Guards and devices', area: 'guards' },
  { key: 'roster', label: 'Roster', area: 'guards' },
  { key: 'patrol', label: 'Patrol', area: 'guards' },
  { key: 'incidents', label: 'Incidents', area: 'incidents' },
  { key: 'sos', label: 'SOS', area: 'incidents' },
  { key: 'cards', label: 'Access cards', area: 'cards' },
  { key: 'keys', label: 'Key register', area: 'cards' },
  // module 27 (27.7): gate console sync and settings
  { key: 'sync', label: 'Sync health', area: 'guards' },
  { key: 'console', label: 'Console settings', area: 'guards' },
];

/** Admin Security (spec 11.3): a tab per area the member's permissions allow; `?tab=sos` opens one directly. */
export function SecurityScreen() {
  const S = PERMISSIONS.security;
  const guardsView = usePermission(S.guards.view);
  const guardsCreate = usePermission(S.guards.create);
  const guardsEdit = usePermission(S.guards.edit);
  const guardsDelete = usePermission(S.guards.delete);
  const incView = usePermission(S.incidents.view);
  const incEdit = usePermission(S.incidents.edit);
  const cardsView = usePermission(S.accessCards.view);
  const cardsCreate = usePermission(S.accessCards.create);
  const cardsEdit = usePermission(S.accessCards.edit);
  const cardsDelete = usePermission(S.accessCards.delete);
  // Writes need the feature in the plan (spec 8.6, 8.9, 8.13.3, 8.14); without it the lists show the upgrade card.
  const shiftsOn = useFeature('visitor.shift_handover_log');
  const patrolOn = useFeature('visitor.guard_patrolling_with_qr_checkpoints');
  const incidentsOn = useFeature('visitor.incident_reports');
  const cardsOn = useFeature('visitor.access_cards_and_key_register');
  const params = useSearchParams();
  const allowed = { guards: guardsView, incidents: incView, cards: cardsView };
  const tabs = ALL.filter(t => allowed[t.area]);
  const asked = params?.get('tab') as SecurityTab | null;
  const [picked, setPicked] = useState<SecurityTab | null>(null);
  const tab = tabs.find(t => t.key === (picked ?? asked))?.key ?? tabs[0]?.key;
  // `gate.sync_rejected` deep link: /security?tab=sync&batchId=<id> opens that batch
  const batchId = Number(params?.get('batchId'));
  const initialBatchId = asked === 'sync' && Number.isInteger(batchId) && batchId > 0 ? batchId : null;

  return (
    <Page>
      <PageHead
        title="Security"
        sub="Gate devices, guard shifts, patrol rounds, incidents, SOS, access cards, keys and gate console sync."
      />
      {!tab ? (
        <Card>
          <EmptyState title="Nothing to show" text="You do not have access to any security area." />
        </Card>
      ) : (
        <Card>
          <Tabs
            label="Security"
            tabs={tabs.map(({ key, label }) => ({ key, label }))}
            value={tab}
            onChange={setPicked}
          />
          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
            {tab === 'guards' && (
              <DevicesTab canCreate={guardsCreate} canEdit={guardsEdit} canDelete={guardsDelete} />
            )}
            {tab === 'roster' && (
              <RosterTab canCreate={guardsCreate && shiftsOn} canEdit={guardsEdit && shiftsOn} />
            )}
            {tab === 'patrol' && (
              <PatrolTab canCreate={guardsCreate && patrolOn} canEdit={guardsEdit && patrolOn} />
            )}
            {tab === 'incidents' && <IncidentsTab canEdit={incEdit && incidentsOn} />}
            {tab === 'sos' && <SosTab canEdit={incEdit} />}
            {tab === 'cards' && (
              <CardsTab
                canCreate={cardsCreate && cardsOn}
                canEdit={cardsEdit && cardsOn}
                canDelete={cardsDelete && cardsOn}
              />
            )}
            {tab === 'keys' && <KeysTab canCreate={cardsCreate && cardsOn} canEdit={cardsEdit && cardsOn} />}
            {tab === 'sync' && <SyncHealthTab initialBatchId={initialBatchId} />}
            {tab === 'console' && <ConsoleSettingsTab canEdit={guardsEdit} />}
          </div>
        </Card>
      )}
    </Page>
  );
}
