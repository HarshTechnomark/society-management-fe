'use client';
import { useEffect } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useT } from '@/lib/i18n';
import { closePushCard, refreshPushState, snoozePush, turnOnPush, usePush } from '@/lib/resident/pwa/push';

/** What the push card says in each state of spec 6.2 (soft ask, blocked help, iPhone without web push, on). */
function PushBody({ inline }: { inline?: boolean }) {
  const { t } = useT();
  const { state, busy, error } = usePush();
  if (state === 'BLOCKED')
    return (
      <div className="flex flex-col gap-2 text-[0.9rem]">
        {inline && <p className="font-bold">{t('push.blocked.title')}</p>}
        <p>{t('push.blocked.help')}</p>
        <ul className="list-disc pl-5 text-muted">
          <li>{t('push.blocked.chrome')}</li>
          <li>{t('push.blocked.safari')}</li>
        </ul>
        <p className="text-muted">{t('push.blocked.whatsapp')}</p>
      </div>
    );
  if (state === 'IOS_UNSUPPORTED') return <p className="text-[0.9rem]">{t('push.ios.help')}</p>;
  if (state === 'UNAVAILABLE') return <p className="text-[0.9rem]">{t('push.unavailable')}</p>;
  if (state === 'ON') return <p className="text-[0.9rem] font-semibold text-ok">{t('push.on')}</p>;
  return (
    <div className="flex flex-col gap-3">
      {inline && <p className="text-[1rem] font-bold">{t('push.soft.title')}</p>}
      <ul className="flex flex-col gap-1.5 text-[0.9rem]">
        {(
          ['push.soft.benefitVisitor', 'push.soft.benefitPayment', 'push.soft.benefitEmergency'] as const
        ).map(k => (
          <li key={k} className="flex items-center gap-2">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              aria-hidden="true"
            >
              <path d="m5 12 5 5 9-10" />
            </svg>
            {t(k)}
          </li>
        ))}
      </ul>
      {state === 'SNOOZED' && inline && <p className="text-[0.85rem] text-muted">{t('push.snoozed')}</p>}
      {error && (
        <p role="alert" className="text-[0.85rem] font-semibold text-bad">
          {t('push.error')}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button className="min-h-[44px]" loading={busy} onClick={() => void turnOnPush()}>
          {t('push.soft.turnOn')}
        </Button>
        {!inline && (
          <Button variant="glass" className="min-h-[44px]" disabled={busy} onClick={() => void snoozePush()}>
            {t('push.soft.notNow')}
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * The soft prompt sheet (spec 6.2 SOFT_PROMPT, key `push.soft.title`) after a meaningful action, and the blocked help
 * after a refusal. Mounted once by the shell; opened by `requestPushPrompt()`.
 */
export function PushPromptSheet() {
  const { t } = useT();
  const { open, state } = usePush();
  const title =
    state === 'BLOCKED'
      ? t('push.blocked.title')
      : state === 'ON'
        ? t('install.push.title')
        : t('push.soft.title');
  // Esc or the close button on the soft ask counts as "Not now" (BR-25-18)
  const close = () =>
    state === 'SOFT_PROMPT' || state === 'NOT_ASKED' ? void snoozePush() : closePushCard();
  return (
    <Modal open={open} onClose={close} title={title}>
      <PushBody />
      {state !== 'SOFT_PROMPT' && state !== 'NOT_ASKED' && state !== 'BROWSER_PROMPT' && (
        <div className="mt-4">
          <Button variant="glass" className="min-h-[44px]" onClick={closePushCard}>
            {t('push.close')}
          </Button>
        </div>
      )}
    </Modal>
  );
}

/** Push status on Profile › Install (and Profile › Notifications, part c): the resident asked, so no timing guard. */
export function PushCard() {
  const { t } = useT();
  useEffect(() => {
    void refreshPushState();
  }, []);
  return (
    <section aria-labelledby="push-card-title" className="glass flex flex-col gap-3 p-5">
      <h2 id="push-card-title" className="text-[1.05rem] font-bold">
        {t('install.push.title')}
      </h2>
      <PushBody inline />
    </section>
  );
}
