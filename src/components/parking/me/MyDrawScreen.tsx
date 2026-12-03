'use client';
import Link from 'next/link';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { DrawResult, MASKED_LABEL } from '@/components/parking/waitlist/DrawResult';
import { PARKING_FEATURE } from '@/components/parking/waitlist/format';
import { Button, buttonClasses } from '@/components/ui/Button';
import { useLoad } from '@/hooks/useLoad';
import { parkingMeService as svc } from '@/services/parking.me';
import { PARKING_ME_PATH } from './MyParkingScreen';
import { ParkingPlanGate } from './ParkingPlanGate';

/**
 * Resident lottery result, "How was this decided?" (spec 11.2; `GET /me/parking/draws/:drawKey`). Only flats that took
 * part may open it; other flats read `X-XXXX` (hashes and ranks stay), so every unmasked row is the caller's flat.
 */
export function MyDrawScreen({ drawKey }: { drawKey: string }) {
  return (
    <ParkingPlanGate title="Lottery result" feature={PARKING_FEATURE.waitlist}>
      <Inner drawKey={drawKey} />
    </ParkingPlanGate>
  );
}

function Inner({ drawKey }: { drawKey: string }) {
  const load = useLoad(() => svc.draw(drawKey), drawKey);
  return (
    <Page>
      <PageHead
        title="Lottery result"
        sub="Every step of the draw, so you can check it yourself."
        actions={
          <Link href={`${PARKING_ME_PATH}/waitlist`} className={buttonClasses('glass', 'sm')}>
            Waitlist
          </Link>
        }
      />
      {load.loading ? (
        <div className="skeleton h-64 w-full" />
      ) : !load.data ? (
        <ErrorState
          error={load.error}
          action={<Button onClick={load.reload}>Retry</Button>}
          notFoundAction={
            <Link href={`${PARKING_ME_PATH}/waitlist`} className={buttonClasses('glass', 'sm')}>
              Back to the waitlist
            </Link>
          }
        />
      ) : (
        <Card>
          <DrawResult draw={load.data} mine={label => label !== MASKED_LABEL} />
        </Card>
      )}
    </Page>
  );
}
