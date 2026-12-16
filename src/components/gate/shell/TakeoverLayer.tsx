'use client';
/** The full-screen takeover layer (spec 27 11.1, BR-27-61): over everything, one at a time, focus kept inside. */
import { useEffect, useRef } from 'react';
import { useTakeover } from '@/lib/gate/GateProvider';
import { TAKEOVER_LOOK } from '@/lib/gate/takeover';
import { useT } from '@/lib/i18n';

const TONE = { ok: 'g-tone-ok', bad: 'g-tone-red', muted: 'g-tone-muted', info: 'g-tone-blue' };

export function TakeoverLayer() {
  const { t } = useT();
  const { current, clear } = useTakeover();
  const ref = useRef<HTMLDivElement>(null);
  const look = current ? TAKEOVER_LOOK[current.kind] : null;
  const autoClose = current?.autoCloseMs ?? look?.autoCloseMs;

  useEffect(() => {
    if (!current) return;
    ref.current?.focus();
    if (!autoClose) return;
    const id = setTimeout(clear, autoClose);
    return () => clearTimeout(id);
  }, [current, autoClose, clear]);

  if (!current || !look) return null;
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-live={
        current.assertive || current.kind === 'SOS' || current.kind === 'BLACKLIST' ? 'assertive' : 'polite'
      }
      aria-label={t(current.titleKey ?? look.titleKey, current.values)}
      data-testid="gate-takeover"
      data-kind={current.kind}
      className={`fixed inset-0 z-[60] flex flex-col items-center justify-center gap-6 p-6 text-center ${TONE[look.tone]}`}
    >
      {current.render ? (
        current.render(clear)
      ) : (
        <>
          <span aria-hidden="true" className="text-[6rem] leading-none font-bold">
            {look.icon}
          </span>
          <h1 className="text-[2.5rem] font-bold">{t(current.titleKey ?? look.titleKey, current.values)}</h1>
          {current.textKey && <p className="max-w-2xl text-[1.5rem]">{t(current.textKey, current.values)}</p>}
          <button type="button" className="g-btn g-btn-primary min-w-[16rem]" onClick={clear}>
            {t('gate.takeover.close')}
          </button>
        </>
      )}
    </div>
  );
}
