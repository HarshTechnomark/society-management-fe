'use client';
/**
 * Emergency profile block of the SOS card (module 09 8.20, BR-27-18, BR-27-67): read online once when the card
 * opens, refreshed by hand, kept ONLY in this component's memory. It disappears with the card (resolve, close,
 * lock). Contacts are unmasked on purpose (call buttons) and shown nowhere else. A plan without the feature (402),
 * a closed SOS (403) or an SOS without a flat (404) hides the block.
 */
import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/apiClient';
import { useT, type MessageKey } from '@/lib/i18n';
import { gateSafetyService, type EmergencyProfiles } from '@/services/gate/safety.service';

type Load =
  { kind: 'loading' } | { kind: 'ok'; data: EmergencyProfiles } | { kind: 'hidden' } | { kind: 'offline' };

export function EmergencyProfile({ sosId }: { sosId: number }) {
  const { t } = useT();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });

  const [nonce, setNonce] = useState(0);
  const fetchIt = () => {
    setLoad({ kind: 'loading' });
    setNonce(n => n + 1);
  };

  // once per card open and on Refresh; memory only, dropped with the card (BR-27-18)
  useEffect(() => {
    let live = true;
    gateSafetyService.emergencyProfiles(sosId).then(
      data => live && setLoad({ kind: 'ok', data }),
      (e: unknown) =>
        live &&
        setLoad(
          e instanceof ApiError && e.status !== 0 && e.status < 500
            ? { kind: 'hidden' }
            : { kind: 'offline' },
        ),
    );
    return () => {
      live = false;
    };
  }, [sosId, nonce]);

  if (load.kind === 'hidden') return null;
  return (
    <section
      aria-label={t('gate.safety.profile.title')}
      className="w-full min-w-0 rounded-2xl bg-white p-4 text-left text-[#111]"
      data-testid="gate-sos-profile"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[1.25rem] font-bold">{t('gate.safety.profile.title')}</h2>
        <button type="button" className="g-btn" onClick={() => void fetchIt()}>
          ↻ {t('gate.safety.refresh')}
        </button>
      </div>
      {load.kind === 'loading' && <p>{t('gate.safety.loading')}</p>}
      {load.kind === 'offline' && <p>{t('gate.safety.profile.offline')}</p>}
      {load.kind === 'ok' && load.data.people.length === 0 && <p>{t('gate.safety.profile.none')}</p>}
      {load.kind === 'ok' && (
        <ul className="mt-2 grid gap-3 md:grid-cols-2">
          {load.data.people.map((p, i) => (
            <li key={`${p.name}-${i}`} className="min-w-0 rounded-xl border border-black/15 p-3">
              <p className="text-[1.125rem] font-bold">
                {p.name}
                {p.age !== null && (
                  <span className="font-normal"> · {t('gate.safety.profile.age', { n: p.age })}</span>
                )}
              </p>
              <ul className="mt-1 flex flex-wrap gap-2 text-[0.95rem]">
                {p.bloodGroup && (
                  <li className="g-chip">{t('gate.safety.profile.blood', { g: bloodText(p.bloodGroup) })}</li>
                )}
                {p.isSeniorCitizen && <li className="g-chip">{t('gate.safety.profile.senior')}</li>}
                {p.isDifferentlyAbled && <li className="g-chip">{t('gate.safety.profile.disabled')}</li>}
              </ul>
              {p.mobilityNote && <Line k="gate.safety.profile.mobility" v={p.mobilityNote} />}
              {p.medicalNotes && <Line k="gate.safety.profile.medical" v={p.medicalNotes} />}
              {p.preferredHospital && <Line k="gate.safety.profile.hospital" v={p.preferredHospital} />}
              {p.contacts.length > 0 && (
                <div className="mt-2 grid gap-2">
                  {p.contacts.map(c => (
                    <a key={`${c.name}-${c.mobile}`} href={`tel:${c.mobile}`} className="g-btn justify-start">
                      ☎ {c.name}
                      {c.relation ? ` (${c.relation})` : ''} · {c.mobile}
                    </a>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Line({ k, v }: { k: MessageKey; v: string }) {
  const { t } = useT();
  return (
    <p className="mt-1 break-words">
      <span className="font-semibold">{t(k)}:</span> {v}
    </p>
  );
}

/** `B_POS` → `B+`. */
export const bloodText = (g: string) => g.replace('_POS', '+').replace('_NEG', '-');
