'use client';
/**
 * Part b owns this folder: Events (spec 26 section 11.3). Screens inside the module 25 shell through
 * `ResidentCommunityFrame`: the list (`EventList`), the detail with RSVP, fee, gallery and Manage (`EventDetail`), and
 * the create / propose / edit form (`EventForm`, "Create event" only when `/community/config` says `canCreateEvents`).
 */
import { Skeleton } from '@/components/resident/states/States';
import { useT } from '@/lib/i18n';
import { eventsService } from '@/services/community/events.service';
import { ItemLoader } from '../AreaList';
import { ResidentCommunityFrame } from '../ResidentCommunityFrame';
import { CreateLink } from '../Placeholder';
import { useCommunityConfig } from '../../hooks';
import { EventDetail } from './EventDetail';
import { EventForm } from './EventForm';
import { EventList } from './EventList';

export function EventsScreen() {
  const { t } = useT();
  const { config } = useCommunityConfig();
  return (
    <ResidentCommunityFrame
      area="events"
      lead={t('community.events.lead')}
      actions={
        config?.canCreateEvents ? (
          <CreateLink
            href="/community/events/new"
            label={config.eventsNeedApproval ? t('community.events.propose') : t('community.events.create')}
          />
        ) : null
      }
    >
      <EventList />
    </ResidentCommunityFrame>
  );
}

export function EventDetailScreen({ eventId }: { eventId: number }) {
  const { t } = useT();
  return (
    <ResidentCommunityFrame area="events" title={t('community.events.detail')} segments={false}>
      <EventDetail eventId={eventId} />
    </ResidentCommunityFrame>
  );
}

export function EventNewScreen() {
  const { t } = useT();
  const { config, error } = useCommunityConfig();
  return (
    <ResidentCommunityFrame
      area="events"
      title={config?.eventsNeedApproval ? t('community.events.propose') : t('community.events.create')}
      segments={false}
    >
      {config || error ? <EventForm event={null} /> : <Skeleton lines={6} card />}
    </ResidentCommunityFrame>
  );
}

export function EventEditScreen({ eventId }: { eventId: number }) {
  const { t } = useT();
  const { config, error } = useCommunityConfig();
  return (
    <ResidentCommunityFrame area="events" title={t('community.eventForm.editTitle')} segments={false}>
      {config || error ? (
        <ItemLoader load={() => eventsService.get(eventId)} loadKey={eventId}>
          {e => <EventForm event={e} />}
        </ItemLoader>
      ) : (
        <Skeleton lines={6} card />
      )}
    </ResidentCommunityFrame>
  );
}
