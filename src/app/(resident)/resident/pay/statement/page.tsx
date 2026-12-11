import { ActiveUnitStatement } from '@/components/resident/pay/ActiveUnitStatement';

export const metadata = { title: 'Statement' };

/** Spec 11.6 Statement: the flat of `?unitId=` (old `/bills/statement/<unitId>` links) or the active flat. */
export default async function Page({ searchParams }: { searchParams: Promise<{ unitId?: string }> }) {
  const { unitId } = await searchParams;
  return <ActiveUnitStatement unitId={unitId && /^[1-9]\d{0,9}$/.test(unitId) ? Number(unitId) : null} />;
}
