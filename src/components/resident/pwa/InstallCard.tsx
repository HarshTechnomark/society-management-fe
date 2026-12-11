'use client';
import { Button } from '@/components/ui/Button';
import { useT } from '@/lib/i18n';
import { useInstall } from '@/lib/resident/pwa/install';

/** Share, Add to Home Screen, Add: the three iPhone steps (spec 11.2), each with a small drawing. */
const IOS_STEPS = [
  {
    key: 'install.ios.step1' as const,
    icon: <path d="M12 3v12M8 7l4-4 4 4M5 11v9h14v-9" />,
  },
  {
    key: 'install.ios.step2' as const,
    icon: (
      <>
        <rect x="4" y="4" width="16" height="16" rx="4" />
        <path d="M12 8v8M8 12h8" />
      </>
    ),
  },
  { key: 'install.ios.step3' as const, icon: <path d="m5 12 5 5 9-10" /> },
];

/**
 * The install card (spec 25 section 11.2, BR-25-19): Android and desktop Chrome get our button, which opens the
 * browser's dialog; iPhone gets the three steps; other browsers a short hint; an installed app says so. Home (part a,
 * tip `installApp`) shows it with `compact`; Profile › Install shows it in full.
 */
export function InstallCard({ compact }: { compact?: boolean }) {
  const { t } = useT();
  const { platform, prompt } = useInstall();
  return (
    <section
      aria-labelledby="install-card-title"
      className="glass flex flex-col gap-3 p-5"
      data-platform={platform}
    >
      <h2 id="install-card-title" className="text-[1.05rem] font-bold">
        {platform === 'IOS' ? t('install.ios.title') : t('install.title')}
      </h2>
      {platform === 'INSTALLED' ? (
        <p className="text-[0.9rem] font-semibold text-ok">{t('install.installed')}</p>
      ) : (
        <>
          {!compact && <p className="text-[0.9rem] text-muted">{t('install.text')}</p>}
          {platform === 'PROMPT' && (
            <div>
              <Button className="min-h-[44px]" onClick={() => void prompt()}>
                {t('install.button')}
              </Button>
            </div>
          )}
          {platform === 'IOS' && (
            <ol className="flex flex-col gap-2">
              {IOS_STEPS.map((s, i) => (
                <li key={s.key} className="flex items-center gap-3 text-[0.9rem]">
                  <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/70 text-navy">
                    <svg
                      width="22"
                      height="22"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      {s.icon}
                    </svg>
                  </span>
                  <span>
                    <span className="sr-only">{i + 1}. </span>
                    {t(s.key)}
                  </span>
                </li>
              ))}
            </ol>
          )}
          {platform === 'MANUAL' && <p className="text-[0.9rem]">{t('install.manual')}</p>}
        </>
      )}
    </section>
  );
}
