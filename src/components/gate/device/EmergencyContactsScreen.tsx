'use client';
/**
 * Emergency Contacts (spec 27 11.2, 2.3 `console.emergencyContacts`, BR-27-51): the national numbers (112, police 100,
 * fire 101, ambulance 108) and the society's own numbers from the cached console config, each a `tel:` button.
 * Works offline: the config is kept by the engine (sealed `lastConfig`) and re-read after every refresh.
 * The numbers are shown in full on purpose (spec BR-27-67 masks residents' mobiles, not these).
 */
import { NATIONAL_NUMBERS } from '@/components/gate/home/SosTile';
import { useConsoleConfig, useOnline } from '@/components/gate/home/hooks';
import { HomeButton } from '@/components/gate/shell/GateLink';
import { useT } from '@/lib/i18n';

export function EmergencyContactsScreen() {
  const { t } = useT();
  const config = useConsoleConfig();
  const online = useOnline();
  const contacts = config?.settings.emergencyContacts ?? [];
  return (
    <main
      className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-4 p-4 pb-24 md:p-6 md:pb-24"
      data-testid="gate-emergency-contacts"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <HomeButton />
        <h1 className="text-[1.75rem] font-bold">{t('gate.device.contacts.title')}</h1>
      </div>

      <section aria-labelledby="gate-contacts-national" className="flex flex-col gap-3">
        <h2 id="gate-contacts-national" className="text-[1.25rem] font-bold">
          {t('gate.device.contacts.national')}
        </h2>
        <ul className="grid grid-cols-2 gap-[var(--g-gap)] md:grid-cols-4">
          {NATIONAL_NUMBERS.map(n => (
            <li key={n.number}>
              <a
                href={`tel:${n.number}`}
                data-testid={`gate-call-${n.number}`}
                aria-label={t('gate.device.contacts.call', { label: t(n.labelKey), number: n.number })}
                className="g-btn g-btn-primary w-full flex-col !py-2"
              >
                <span className="text-[1.75rem] font-bold">
                  <span aria-hidden="true">☎ </span>
                  {n.number}
                </span>
                <span className="text-[0.875rem]">{t(n.labelKey)}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="gate-contacts-society" className="flex flex-col gap-3">
        <h2 id="gate-contacts-society" className="text-[1.25rem] font-bold">
          {t('gate.device.contacts.society')}
        </h2>
        {contacts.length === 0 ? (
          <p role="status" className="g-tone-muted rounded-2xl p-4" data-testid="gate-contacts-empty">
            {t(config ? 'gate.device.contacts.empty' : 'gate.device.contacts.unknown')}
          </p>
        ) : (
          <ul className="grid gap-[var(--g-gap)] md:grid-cols-2">
            {contacts.map(c => (
              <li key={`${c.label}-${c.number}`}>
                <a
                  href={`tel:${c.number}`}
                  data-testid="gate-contact"
                  aria-label={t('gate.device.contacts.call', { label: c.label, number: c.number })}
                  className="g-btn w-full !justify-between !py-3 text-left"
                >
                  <span className="text-[1.25rem] font-bold">
                    <span aria-hidden="true">☎ </span>
                    {c.label}
                  </span>
                  <span className="text-[1.25rem] font-semibold">{c.number}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
        {!online && config && (
          <p className="text-[var(--g-muted)]" data-testid="gate-contacts-offline">
            {t('gate.device.contacts.offline')}
          </p>
        )}
      </section>
    </main>
  );
}
