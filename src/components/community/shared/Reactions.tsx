'use client';
/**
 * Spec 26 section 8.7 / 11.1 reaction bar for posts and comments: the five reactions (Like, Love, Celebrate, Thanks,
 * Support), the total count and the caller's own reaction. Tapping the main button adds LIKE or removes the own
 * reaction; "More reactions" opens the row of five (a different reaction replaces the old one, count unchanged).
 * The API answers `{ reactionCount, myReaction }`; the bar shows that answer (no optimistic guess on errors).
 */
import { useEffect, useRef, useState } from 'react';
import { cx } from '@/components/ui/cx';
import { useToast } from '@/components/ui/Toast';
import { useT, type MessageKey } from '@/lib/i18n';
import { communityErrorText } from '@/services/community/errors';
import { REACTIONS, type Reaction, type ReactionResult } from '@/types/community';

/** Glyph per reaction (decorative; the label is the accessible name). */
export const REACTION_GLYPH: Record<Reaction, string> = {
  LIKE: '\u{1F44D}',
  LOVE: '\u{2764}\u{FE0F}',
  CELEBRATE: '\u{1F389}',
  THANKS: '\u{1F64F}',
  SUPPORT: '\u{1F4AA}',
};

export function ReactionBar({
  count,
  mine,
  react,
  unreact,
  disabled = false,
  compact = false,
  onChange,
}: {
  count: number;
  mine: Reaction | null;
  react: (r: Reaction) => Promise<ReactionResult>;
  unreact: () => Promise<ReactionResult>;
  /** Read-only (not published, banned, no flat): the count stays visible. */
  disabled?: boolean;
  compact?: boolean;
  onChange?: (r: ReactionResult) => void;
}) {
  const { t } = useT();
  const toast = useToast();
  const [state, setState] = useState<ReactionResult>({ reactionCount: count, myReaction: mine });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // a poll or reload brings new numbers (state derived from props, no effect)
  const [seen, setSeen] = useState({ count, mine });
  if (seen.count !== count || seen.mine !== mine) {
    setSeen({ count, mine });
    setState({ reactionCount: count, myReaction: mine });
  }

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  async function run(fn: () => Promise<ReactionResult>) {
    setBusy(true);
    setOpen(false);
    try {
      const r = await fn();
      setState(r);
      onChange?.(r);
    } catch (e) {
      toast.show(communityErrorText(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  const pick = (r: Reaction) => run(() => (state.myReaction === r ? unreact() : react(r)));
  const label = (r: Reaction) => t(`community.reaction.${r}` as MessageKey);
  const main = state.myReaction;

  return (
    <div ref={box} className="relative flex items-center gap-1" data-testid="reaction-bar">
      <button
        type="button"
        disabled={disabled || busy}
        aria-pressed={!!main}
        onClick={() => void (main ? run(unreact) : run(() => react('LIKE')))}
        className={cx(
          'inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3 font-semibold disabled:opacity-60',
          compact ? 'text-[12.5px]' : 'text-[13.5px]',
          main ? 'bg-[rgba(201,169,97,0.3)] text-gold-ink' : 'hover:bg-[rgba(20,35,44,0.06)]',
        )}
      >
        <span aria-hidden="true">{REACTION_GLYPH[main ?? 'LIKE']}</span>
        <span>{main ? label(main) : t('community.reaction.react')}</span>
      </button>
      <button
        type="button"
        disabled={disabled || busy}
        aria-expanded={open}
        aria-label={t('community.reaction.more')}
        onClick={() => setOpen(o => !o)}
        className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full text-[15px] font-bold hover:bg-[rgba(20,35,44,0.06)] disabled:opacity-60"
      >
        +
      </button>
      <span className="text-[12.5px] text-muted" data-testid="reaction-count">
        {t('community.reaction.count', { count: state.reactionCount })}
      </span>
      {open && (
        <div
          role="group"
          aria-label={t('community.reaction.pick')}
          className="glass absolute bottom-[calc(100%+6px)] left-0 z-20 flex gap-1 p-1.5 shadow-[0_8px_30px_rgba(20,35,44,0.16)]"
        >
          {REACTIONS.map(r => (
            <button
              key={r}
              type="button"
              aria-pressed={state.myReaction === r}
              aria-label={label(r)}
              title={label(r)}
              onClick={() => void pick(r)}
              className={cx(
                'inline-flex h-10 w-10 items-center justify-center rounded-full text-[20px]',
                state.myReaction === r ? 'bg-[rgba(201,169,97,0.35)]' : 'hover:bg-[rgba(20,35,44,0.06)]',
              )}
            >
              <span aria-hidden="true">{REACTION_GLYPH[r]}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
