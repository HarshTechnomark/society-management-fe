'use client';
import Link from 'next/link';
import { useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Page, PageHead } from '@/components/common/PageHead';
import { Segments } from '@/components/residents/common';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Pager } from '@/components/visitors/common';
import { PERMISSIONS } from '@/constants/permissions';
import { useFeature } from '@/hooks/useFeature';
import { AMENITY_FEATURE } from '@/components/amenities/resident/AmenityPlanGate';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { amenitiesAdminService } from '@/services/amenitiesAdmin.service';
import type { AmenityListItem, AmenityStatus } from '@/types/amenities';
import { AmenityEditor } from './AmenityEditor';
import { BlackoutsPanel } from './BlackoutsPanel';
import { MODE_LABEL, MODEL_LABEL, TYPE_LABEL, isPlanError, plainError, rateText } from './format';

/** One amenity card (spec 11.1): photo tile, name, type chip, location, capacity, rate, status, upcoming count. */
export function AmenityCard({ a, onOpen }: { a: AmenityListItem; onOpen: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open ${a.name}`}
        className="glass flex h-full w-full flex-col overflow-hidden text-left transition hover:shadow-lg"
      >
        {a.coverPhotoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={a.coverPhotoUrl} alt="" className="h-24 w-full object-cover" />
        ) : (
          <div
            aria-hidden="true"
            className="flex h-24 w-full items-center justify-center bg-[linear-gradient(135deg,#143041,#2c5a73)] text-[30px] font-bold text-[#FDF8EE]"
          >
            {a.name.slice(0, 1).toUpperCase()}
          </div>
        )}
        <div className="flex flex-1 flex-col gap-1.5 p-4">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[16px] font-bold">{a.name}</span>
            <Chip tone={a.status === 'ACTIVE' ? 'ok' : 'neutral'}>
              {a.status === 'ACTIVE' ? 'Active' : 'Inactive'}
            </Chip>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Chip tone="info">{TYPE_LABEL[a.amenityType] ?? a.amenityType}</Chip>
            {a.requiresApproval && <Chip tone="gold">Needs approval</Chip>}
          </div>
          <p className="text-[13px] text-muted">
            {[
              a.location?.pathLabel,
              `${a.capacity} people`,
              MODE_LABEL[a.bookingMode],
              MODEL_LABEL[a.slotModel],
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <p className="mt-auto flex items-center justify-between gap-2 text-[14px]">
            <span className="font-semibold">{rateText(a.pricingModel, a.memberRatePaise, a.slotModel)}</span>
            <span className="text-[13px] text-muted">{a.upcomingBookings} upcoming</span>
          </p>
        </div>
      </button>
    </li>
  );
}

/** Admin › Amenities (spec 11.1): card grid, filter chips, Add amenity, editor drawer. */
export function AmenitiesScreen() {
  const P = PERMISSIONS.amenities.amenities;
  // spec 2.2: writes need the plan key; a downgraded society keeps lists and details read-only, so actions hide
  const inPlan = useFeature(AMENITY_FEATURE);
  const canCreate = usePermission(P.create) && inPlan;
  const canEdit = usePermission(P.edit) && inPlan;
  const canDelete = usePermission(P.delete) && inPlan;
  const blackoutsOn = useFeature('amenities.blackout_maintenance');
  const [status, setStatus] = useState<AmenityStatus>('ACTIVE');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<number | 'new' | null>(null);
  const [tick, setTick] = useState(0);
  const query = { status, page, limit: 24, sortBy: 'sortOrder' as const };
  const load = useLoad(() => amenitiesAdminService.list(query), `${JSON.stringify(query)}-${tick}`);
  const add = canCreate ? <Button onClick={() => setOpen('new')}>Add amenity</Button> : undefined;

  return (
    <Page>
      <PageHead
        title="Amenities"
        sub="Clubhouse, gym, courts and rooms residents can book."
        actions={
          <>
            {blackoutsOn && (
              <Link href="/admin/amenities/blackouts" className={buttonClasses('glass')}>
                Blackouts
              </Link>
            )}
            <Link href="/admin/bookings" className={buttonClasses('glass')}>
              Bookings
            </Link>
            {add}
          </>
        }
      />
      <Segments
        label="Amenity status"
        options={[
          { key: 'ACTIVE' as const, label: 'Active' },
          { key: 'INACTIVE' as const, label: 'Inactive' },
        ]}
        value={status}
        onChange={k => {
          setStatus(k);
          setPage(1);
        }}
      />
      {load.error != null ? (
        isPlanError(load.error) ? (
          <PlanLocked title="Amenity booking" />
        ) : (
          <ErrorState
            error={plainError(load.error)}
            action={
              <Button size="sm" onClick={load.reload}>
                Try again
              </Button>
            }
          />
        )
      ) : load.loading || !load.data ? (
        <ul aria-busy="true" aria-label="Loading" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map(i => (
            <li key={i} className="skeleton h-[220px] w-full" data-testid="skeleton-card" />
          ))}
        </ul>
      ) : load.data.items.length === 0 ? (
        status === 'ACTIVE' ? (
          <EmptyState title="No amenities yet. Add your clubhouse, gym or courts." action={add} />
        ) : (
          <EmptyState title="No inactive amenities" />
        )
      ) : (
        <>
          <ul aria-label="Amenities" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {load.data.items.map(a => (
              <AmenityCard key={a.id} a={a} onOpen={() => setOpen(a.id)} />
            ))}
          </ul>
          <Pager page={page} totalPages={load.data.totalPages} onPage={setPage} label="Pages of amenities" />
        </>
      )}
      {open !== null && (
        <AmenityEditor
          id={open === 'new' ? null : open}
          canEdit={canEdit}
          canDelete={canDelete}
          onClose={() => setOpen(null)}
          onChanged={() => setTick(t => t + 1)}
        />
      )}
    </Page>
  );
}

/** Admin › Amenities › Blackouts (spec 11.4). */
export function BlackoutsScreen() {
  const canEdit = usePermission(PERMISSIONS.amenities.amenities.edit);
  const blackoutsOn = useFeature('amenities.blackout_maintenance');
  const names = useLoad(
    () =>
      amenitiesAdminService
        .list({ limit: 100, sortBy: 'sortOrder' })
        .then(r => r.items.map(a => ({ id: a.id, name: a.name })))
        .catch(() => [] as { id: number; name: string }[]),
    'amenity-names',
  );
  return (
    <Page>
      <PageHead
        title="Blackouts"
        sub="Close amenities for maintenance, holidays or society events."
        actions={
          <Link href="/admin/amenities" className={buttonClasses('glass')}>
            Amenities
          </Link>
        }
      />
      <section className="glass p-4 sm:p-5">
        {blackoutsOn ? (
          <BlackoutsPanel canEdit={canEdit} amenities={names.data ?? []} />
        ) : (
          <PlanLocked title="Blackouts" />
        )}
      </section>
    </Page>
  );
}
