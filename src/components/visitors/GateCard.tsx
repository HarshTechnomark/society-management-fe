'use client';
import Link from 'next/link';
import { Card } from '@/components/common/PageHead';
import { buttonClasses } from '@/components/ui/Button';
import { PERMISSIONS } from '@/constants/permissions';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { ApiError } from '@/lib/apiClient';
import { plural } from '@/lib/plural';
import { visitorsService } from '@/services/visitors.service';
import type { VisitorSummary } from '@/types/visitors';
import { TYPE_LABEL, age } from './format';

/** The admin home asks once: a 402 or 404 hides the card without asking again on every visit. */
let hidden = false;
export const resetGateCardMemory = () => {
  hidden = false;
};

/** Admin home Today card "At the gate" (spec 11.2), from `GET /visitors/summary`. */
export function GateCard() {
  const can = usePermission(PERMISSIONS.security.visitors.view);
  const load = useLoad<VisitorSummary | null>(async () => {
    if (!can || hidden) return null;
    try {
      return await visitorsService.summary({ background: true });
    } catch (e) {
      // Plan, permission or route missing: stop asking. Other failures just hide the card this time.
      if (e instanceof ApiError && [402, 403, 404].includes(e.status)) hidden = true;
      return null;
    }
  }, String(can));
  if (!can || !load.data) return null;
  const s = load.data;
  return (
    <Card title="At the gate" className="mb-4">
      <p className="text-[15px] font-bold" data-testid="gate-inside">
        {plural(s.insideNow, 'visitor')} inside now
      </p>
      <p className="mb-2 text-[13.5px] text-muted">{plural(s.guardsOnDuty.length, 'guard')} on duty</p>
      {s.latestInside.length > 0 && (
        <ul aria-label="Latest inside" className="flex flex-col gap-2">
          {s.latestInside.slice(0, 3).map(l => (
            <li
              key={l.entryId}
              className="flex justify-between gap-2 rounded-xl bg-white/50 p-2.5 text-[14px]"
            >
              <span className="min-w-0">
                <span className="block font-bold">{l.visitorName}</span>
                <span className="block text-[12.5px] text-muted">
                  {[l.unitLabel, l.purpose ?? TYPE_LABEL[l.visitorType]].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className="shrink-0 text-[12.5px] text-muted">{age(l.checkedInAt)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3">
        <Link href="/admin/visitors" className={buttonClasses('glass', 'sm')}>
          Open
        </Link>
      </div>
    </Card>
  );
}
