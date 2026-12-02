'use client';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Tabs } from '@/components/residents/common';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Button } from '@/components/ui/Button';
import { PERMISSIONS } from '@/constants/permissions';
import { useFeature } from '@/hooks/useFeature';
import { useIsPhone } from '@/hooks/useMediaQuery';
import { usePermission } from '@/hooks/usePermission';
import { AdminBookingDialog } from './AdminBookingDialog';
import { AMENITY_FEATURE } from '@/components/amenities/resident/AmenityPlanGate';
import { BookingCalendar } from './BookingCalendar';
import { BookingDrawer } from './BookingDrawer';
import { BookingsListTab } from './BookingsListTab';
import { SummaryTab } from './SummaryTab';

type TabKey = 'calendar' | 'list' | 'summary';
const TABS: { key: TabKey; label: string }[] = [
  { key: 'calendar', label: 'Calendar' },
  { key: 'list', label: 'List' },
  { key: 'summary', label: 'Summary' },
];

/** Admin › Bookings (spec 11.3): calendar, list, detail drawer and summary. */
export function BookingsScreen({ initialDate }: { initialDate?: string }) {
  const B = PERMISSIONS.amenities.bookings;
  // spec 2.2: no New booking without the plan key (read-only after a downgrade: calendar, list and details still work)
  const inPlan = useFeature(AMENITY_FEATURE);
  const canCreate = usePermission(B.create) && inPlan;
  const canExport = usePermission(B.export);
  const reportOn = useFeature('amenities.booking_revenue_report');
  const phone = useIsPhone();
  const params = useSearchParams();
  const asked = params?.get('tab') as TabKey | null;
  const [tab, setTab] = useState<TabKey>(
    asked && TABS.some(t => t.key === asked) ? asked : phone ? 'list' : 'calendar',
  );
  const linked = Number(params?.get('booking'));
  const [open, setOpen] = useState<number | null>(Number.isInteger(linked) && linked > 0 ? linked : null);
  const [booking, setBooking] = useState<{ amenityId?: number; date?: string } | null>(null);
  const [tick, setTick] = useState(0);
  const changed = () => setTick(t => t + 1);

  return (
    <Page>
      <PageHead
        title="Bookings"
        sub="Who booked which amenity, when, and what it cost."
        actions={canCreate ? <Button onClick={() => setBooking({})}>New booking</Button> : undefined}
      />
      <Card>
        <Tabs label="Bookings" tabs={TABS} value={tab} onChange={setTab} />
        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
          {tab === 'calendar' && (
            <BookingCalendar
              initialDate={initialDate}
              canCreate={canCreate}
              reloadKey={tick}
              onOpen={setOpen}
              onBook={(amenityId, date) => setBooking({ amenityId, date })}
            />
          )}
          {tab === 'list' && <BookingsListTab canExport={canExport} onOpen={setOpen} reloadKey={tick} />}
          {tab === 'summary' &&
            (reportOn ? <SummaryTab /> : <PlanLocked title="The booking revenue report" />)}
        </div>
      </Card>
      {open != null && <BookingDrawer id={open} onClose={() => setOpen(null)} onChanged={changed} />}
      {booking && (
        <AdminBookingDialog
          initialAmenityId={booking.amenityId}
          initialDate={booking.date}
          onClose={() => setBooking(null)}
          onDone={() => {
            setBooking(null);
            changed();
          }}
        />
      )}
    </Page>
  );
}
