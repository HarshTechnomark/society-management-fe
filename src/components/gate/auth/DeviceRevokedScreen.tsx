'use client';
/**
 * Device Revoked (spec 27 BR-27-19, US-27-07): "This tablet was removed from the society". The engine has already
 * wiped the reference data and quarantined unsent events; this screen says how many are kept (7 days) and lets a
 * supervisor start pairing again (`PAIR_AGAIN` → Pairing).
 */
import { useEffect, useState } from 'react';
import { useGateEngine, useGateSession } from '@/lib/gate/GateProvider';
import { useT } from '@/lib/i18n';
import { AuthDialog } from './AuthDialog';

export function DeviceRevokedScreen() {
  const { t } = useT();
  const engine = useGateEngine();
  const { dispatch } = useGateSession();
  const [kept, setKept] = useState(0);
  const [ask, setAsk] = useState(false);

  // counted at mount and again when the engine has moved the unsent items (the screen can show first)
  useEffect(() => {
    let live = true;
    const count = () =>
      void engine
        .db()
        .then(db => db.count('quarantine'))
        .then(n => live && setKept(n))
        .catch(() => undefined);
    count();
    const off = engine.on('revoked', d => {
      if (live && d.quarantined > 0) setKept(d.quarantined);
      count();
    });
    return () => {
      live = false;
      off();
    };
  }, [engine]);

  return (
    <main
      data-testid="gate-revoked"
      className="mx-auto flex min-h-[60dvh] max-w-2xl flex-col justify-center p-6"
    >
      <section
        role="alert"
        className="rounded-3xl border-[length:var(--g-border-w)] border-[var(--g-bad)] bg-[var(--g-bad-bg)] p-8 text-[var(--g-bad)]"
      >
        <p aria-hidden className="text-[3rem] font-black leading-none">
          ⊘
        </p>
        <h1 className="mt-2 text-[2rem] font-bold">{t('gate.revoked.title')}</h1>
        <p className="mt-3 text-[1.25rem]">{t('gate.revoked.text')}</p>
        {kept > 0 && (
          <p data-testid="gate-revoked-kept" className="mt-3 text-[1.125rem] font-semibold">
            {t('gate.auth.revoked.quarantine', { count: kept })}
          </p>
        )}
      </section>
      <button type="button" className="g-btn mt-6" onClick={() => setAsk(true)}>
        {t('gate.auth.revoked.pairAgain')}
      </button>
      {ask && (
        <AuthDialog title={t('gate.auth.revoked.pairAgain')} onCancel={() => setAsk(false)}>
          <p className="text-[1.125rem]">{t('gate.auth.revoked.confirm')}</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <button type="button" className="g-btn" onClick={() => setAsk(false)}>
              {t('gate.auth.cancel')}
            </button>
            <button
              type="button"
              className="g-btn g-btn-primary"
              onClick={() => dispatch({ type: 'PAIR_AGAIN' })}
            >
              {t('gate.auth.continue')}
            </button>
          </div>
        </AuthDialog>
      )}
    </main>
  );
}
