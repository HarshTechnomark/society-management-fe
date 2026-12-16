'use client';
/**
 * Blacklist Hit takeover (BR-27-48, spec 11.2): red, full screen, announced assertively. The guard can only Deny
 * (nothing is queued) or call the supervisor; there is no override on the console.
 */
import { useT } from '@/lib/i18n';
import type { EmergencyContact } from '@/types/gate';

export interface BlacklistHitInfo {
  reason: string;
  personName: string | null;
  mobileLast4: string | null;
  vehicleNumber: string | null;
}

export function BlacklistHitCard({
  hit,
  supervisor,
  onDeny,
}: {
  hit: BlacklistHitInfo;
  supervisor: EmergencyContact | null;
  onDeny: () => void;
}) {
  const { t } = useT();
  return (
    <div data-testid="gate-blacklist-hit" className="flex max-w-2xl flex-col items-center gap-5">
      <span aria-hidden="true" className="text-[6rem] leading-none font-bold">
        ⊘
      </span>
      <h1 className="text-[2.5rem] font-bold">{t('gate.blacklist.title')}</h1>
      <p className="text-[1.5rem]">{t('gate.blacklist.reason', { reason: hit.reason })}</p>
      <ul className="text-[1.25rem]">
        {hit.personName && <li>{t('gate.blacklist.name', { name: hit.personName })}</li>}
        {hit.mobileLast4 && <li>{t('gate.blacklist.mobile', { mobile: `XXXXXX${hit.mobileLast4}` })}</li>}
        {hit.vehicleNumber && <li>{t('gate.blacklist.vehicle', { vehicle: hit.vehicleNumber })}</li>}
      </ul>
      <p className="text-[1.25rem]">{t('gate.blacklist.noOverride')}</p>
      <div className="flex flex-wrap justify-center gap-[var(--g-gap)]">
        <button type="button" className="g-btn g-btn-primary min-w-[14rem]" onClick={onDeny}>
          ✕ {t('gate.blacklist.deny')}
        </button>
        {supervisor ? (
          <a className="g-btn g-btn-primary min-w-[14rem]" href={`tel:${supervisor.number}`}>
            ☎ {t('gate.blacklist.callSupervisor', { label: supervisor.label })}
          </a>
        ) : (
          <p className="text-[1.25rem]">{t('gate.blacklist.callSupervisorNoNumber')}</p>
        )}
      </div>
    </div>
  );
}
