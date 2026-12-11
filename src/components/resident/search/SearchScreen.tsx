'use client';
/**
 * Search `/search?q=` (spec 25 sections 8.7, 11.5, BR-25-25): input with a 300 ms debounce, 2 to 60 characters, results
 * grouped by type (INVOICE, NOTICE, TICKET, DOCUMENT, AMENITY) and opened through `resolveDeepLink`. Empty: "Nothing
 * found for '<q>'"; 429 "Too many tries"; offline the input is disabled with "Needs internet". The query is kept in the
 * URL (`router.replace`) so reload and back work. An older request is aborted when the text changes.
 */
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { cx } from '@/components/ui/cx';
import { ApiError } from '@/lib/apiClient';
import { useT, type MessageKey } from '@/lib/i18n';
import { resolveDeepLink } from '@/lib/resident/deepLinks';
import { useOnline } from '@/lib/resident/online';
import { residentHref } from '@/lib/resident/routes';
import { useActiveUnit } from '@/lib/resident/units';
import { residentService } from '@/services/resident.service';
import { SEARCH_TYPES, type SearchResults, type SearchType } from '@/types/resident';
import { Icon } from '../shell/icons';
import { NeedsInternet, Skeleton } from '../states/States';
import { errorText } from '../states/errorKey';

export const SEARCH_DEBOUNCE_MS = 300;
export const SEARCH_MIN = 2;
export const SEARCH_MAX = 60;

type State =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'done'; data: SearchResults }
  | { kind: 'error'; error: unknown };

const CONTROL = /[\u0000-\u001f\u007f]/g;
const clean = (v: string) => v.replace(CONTROL, '').trim();

export function SearchScreen() {
  const { t } = useT();
  const router = useRouter();
  const params = useSearchParams();
  const online = useOnline();
  const { activeUnitId } = useActiveUnit();
  const [text, setText] = useState(() => (params.get('q') ?? '').slice(0, SEARCH_MAX));
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [attempt, setAttempt] = useState(0);
  const inputId = useId();
  const hintId = useId();
  const lastUrlQ = useRef(params.get('q') ?? '');

  const q = clean(text);
  const tooShort = q.length > 0 && q.length < SEARCH_MIN;
  const searchable = q.length >= SEARCH_MIN && q.length <= SEARCH_MAX;

  useEffect(() => {
    if (!searchable || !online) return;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      setState({ kind: 'loading' });
      if (lastUrlQ.current !== q) {
        lastUrlQ.current = q;
        router.replace(`${residentHref('/search')}?q=${encodeURIComponent(q)}`);
      }
      residentService
        .search({ q, unitId: activeUnitId }, { signal: ctrl.signal })
        .then(data => {
          if (!ctrl.signal.aborted) setState({ kind: 'done', data });
        })
        .catch((error: unknown) => {
          if (!ctrl.signal.aborted) setState({ kind: 'error', error });
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [q, searchable, online, activeUnitId, attempt, router]);

  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col gap-4 px-4 py-4">
      <h1 className="text-[24px] font-bold tracking-tight">{t('search.title')}</h1>
      <form
        role="search"
        onSubmit={e => {
          e.preventDefault();
          setAttempt(a => a + 1);
        }}
      >
        <label htmlFor={inputId} className="sr-only">
          {t('search.label')}
        </label>
        <div className="glass flex min-h-[52px] items-center gap-2 rounded-full px-4">
          <Icon name="search" size={18} />
          <input
            id={inputId}
            type="search"
            autoFocus
            enterKeyHint="search"
            value={text}
            maxLength={SEARCH_MAX}
            disabled={!online}
            onChange={e => setText(e.target.value)}
            placeholder={t('search.placeholder')}
            aria-describedby={hintId}
            aria-invalid={tooShort || undefined}
            className="min-w-0 flex-1 bg-transparent text-[16px] outline-none"
          />
          {text && online && (
            <button
              type="button"
              onClick={() => {
                setText('');
                // the address drops `?q=` too, so a reload or Back does not bring the old words back
                if (lastUrlQ.current) {
                  lastUrlQ.current = '';
                  router.replace(residentHref('/search'));
                }
              }}
              className="min-h-[44px] px-2 text-[13.5px] font-semibold text-muted"
            >
              {t('search.clear')}
            </button>
          )}
        </div>
        <p id={hintId} className="mt-1.5 px-4 text-[12.5px] text-muted">
          {!online ? (
            <NeedsInternet />
          ) : tooShort ? (
            t('search.tooShort', { min: SEARCH_MIN })
          ) : (
            t('search.hint')
          )}
        </p>
      </form>
      <Results
        state={searchable && online ? state : { kind: 'idle' }}
        q={q}
        onRetry={() => setAttempt(a => a + 1)}
      />
    </div>
  );
}

function Results({ state, q, onRetry }: { state: State; q: string; onRetry: () => void }) {
  const { t } = useT();
  if (state.kind === 'idle') return null;
  if (state.kind === 'loading') return <Skeleton card lines={4} />;
  if (state.kind === 'error') {
    const limited = state.error instanceof ApiError && state.error.status === 429;
    return (
      <div role="alert" className="glass flex flex-col items-start gap-2 p-4">
        <p className="text-[14.5px]">{limited ? t('errors.RATE_LIMITED') : errorText(state.error)}</p>
        {!limited && (
          <button
            type="button"
            onClick={onRetry}
            className="min-h-[44px] text-[14px] font-semibold underline"
          >
            {t('states.retry')}
          </button>
        )}
      </div>
    );
  }
  const { results, skipped } = state.data;
  const groups = SEARCH_TYPES.map(type => ({ type, items: results.filter(r => r.type === type) })).filter(
    g => g.items.length,
  );
  return (
    <div className="flex flex-col gap-4">
      <p className="sr-only" aria-live="polite">
        {t('search.count', { count: results.length })}
      </p>
      {!results.length && (
        <p className="glass p-5 text-center text-[15px]" data-testid="search-empty">
          {t('search.empty', { q: state.data.q || q })}
        </p>
      )}
      {groups.map(g => (
        <section key={g.type} aria-labelledby={`search-${g.type}`} className="glass p-4">
          <h2
            id={`search-${g.type}`}
            className="mb-1 text-[13px] font-bold uppercase tracking-wide text-muted"
          >
            {t(`search.type.${g.type}` as MessageKey)}
          </h2>
          <ul className="flex flex-col divide-y divide-black/5">
            {g.items.map(r => (
              <li key={`${r.type}-${r.id}`}>
                <Link
                  href={resolveDeepLink(r.deepLink).href}
                  className="flex min-h-[48px] flex-col justify-center py-2 hover:bg-black/[0.02]"
                >
                  <span className="text-[15px] font-semibold">{r.title}</span>
                  {r.subtitle && <span className="text-[13px] text-muted">{r.subtitle}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {skipped.length > 0 && (
        <p className={cx('px-1 text-[12.5px] text-muted')}>
          {t('search.skipped', {
            types: skipped.map((s: SearchType) => t(`search.type.${s}` as MessageKey)).join(', '),
          })}
        </p>
      )}
    </div>
  );
}
