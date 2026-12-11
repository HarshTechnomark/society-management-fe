'use client';
import { ResidentStatement } from '@/components/maintenance/dues/ResidentStatement';
import { useActiveUnit } from '@/lib/resident/units';
import { useT } from '@/lib/i18n';
import { Empty, Skeleton } from '../states/States';

/**
 * Pay › Statement (spec 11.6) for `unitId` (old `/bills/statement/<unitId>` links) or the active flat. The statement
 * screen of module 11 decides who may see it (owners only, BR-11-62).
 */
export function ActiveUnitStatement({ unitId }: { unitId: number | null }) {
  const { t } = useT();
  const { activeUnitId, activeUnit, loading } = useActiveUnit();
  const id = unitId ?? activeUnitId;
  // owners only (BR-11-62): a tenant or family member of the active flat gets a plain line, not a 404 error
  const relation = activeUnit?.relation;
  if (!unitId && relation && relation !== 'OWNER' && relation !== 'CO_OWNER')
    return <Empty title={t('pay.statement.ownersOnly')} />;
  if (id) return <ResidentStatement unitId={id} />;
  // no flat yet (join request pending) or the flats are still loading
  return loading ? <Skeleton lines={5} card className="m-4" /> : <Empty title={t('shell.flat.none')} />;
}
