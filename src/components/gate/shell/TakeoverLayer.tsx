'use client';
/** The full-screen takeover layer (spec 27 11.1, BR-27-61): over everything, one at a time, focus kept inside. */
import { useEffect, useRef } from 'react';
import type { ToneKind } from '@/lib/gate/behaviour/sound';
import { useTakeover } from '@/lib/gate/GateProvider';
import { TAKEOVER_LOOK, type TakeoverKind } from '@/lib/gate/takeover';
import { gatePrefs } from '@/lib/gate/theme';
import { useT } from '@/lib/i18n';
import { lazyGate } from './lazy';

/** 27.8 (BR-27-58, BR-27-61): the tone of each standard takeover (SOS has its own siren). */
const TAKEOVER_TONE: Partial<Record<TakeoverKind, ToneKind>> = {
  APPROVED: 'approved',
  DENIED: 'denied',
  TIMED_OUT: 'alert',
  BLACKLIST: 'alert',
};

const TONE = { ok: 'g-tone-ok', bad: 'g-tone-red', muted: 'g-tone-muted', info: 'g-tone-blue' };

export function TakeoverLayer() {
  const { t, locale } = useT();
  const { current, clear } = useTakeover();
  const ref = useRef<HTMLDivElement>(null);
  const look = current ? TAKEOVER_LOOK[current.kind] : null;
  const autoClose = current?.autoCloseMs ?? look?.autoCloseMs;

  // tone and, when switched on in Settings, the spoken title
  useEffect(() => {
    if (!current) return;
    const tone = TAKEOVER_TONE[current.kind];
    const text = gatePrefs.get().voice && look ? t(current.titleKey ?? look.titleKey, current.values) : null;
    if (!tone && !text) return;
    // the sound code is a lazy chunk (prefetched when idle, BR-27-64)
    void lazyGate
      .sound()
      .then(m => {
        if (tone) m.playTone(tone);
        if (text) m.speak(text, locale);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per takeover
  }, [current]);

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
