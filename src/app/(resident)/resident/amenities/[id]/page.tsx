import { notFound } from 'next/navigation';
import { AmenityDetailScreen } from '@/components/amenities/resident/AmenityDetailScreen';
import { AmenityPlanGate } from '@/components/amenities/resident/AmenityPlanGate';

export const metadata = { title: 'Book an amenity' };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ unitId?: string }>;
}) {
  const { id } = await params;
  const { unitId } = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  return (
    <AmenityPlanGate>
      <AmenityDetailScreen
        id={Number(id)}
        unitId={unitId && /^\d+$/.test(unitId) ? Number(unitId) : undefined}
      />
    </AmenityPlanGate>
  );
}
