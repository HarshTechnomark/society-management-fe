'use client';
/**
 * F16 Moves and Renovations (spec 27 5.7, BE README 9.7, module 09). Today's moves and renovation permits, stored
 * (sealed) for offline reading and locked unless the reference cache is FRESH (BR-27-14). Move start (the 8-character
 * gate pass code the resident shows, plus `version`) and complete are ONLINE ONLY: they are never queued, and a
 * `423` while the society is suspended shows a plain sentence. `Idempotency-Key` is made once per attempt so a retry
 * replays. Renovations are a read-only list (no gate start or complete in module 09).
 */
import { useState } from 'react';
import { PERMISSIONS } from '@/constants/permissions';
import { useActionKey } from './actionKey';
import { useT, type MessageKey } from '@/lib/i18n';
import { gateDailyService } from '@/services/gate/daily.service';
import { useFeature, useGatePermission, useOnline } from '../home/hooks';
import { failureOf } from '../visitors/errorText';
import { maskMobile } from '../visitors/normalise';
import {
  DailyScreen,
  ErrorNote,
  Field,
  Row,
  SavedNote,
  SourceNote,
  Tabs,
  type ShownError,
} from './DailyScreen';
import { dailyCodeKey } from './errorText';
import { useCachedList } from './listCache';
import { normaliseMoveCode } from './rules';
import type { MoveItem, RenovationItem } from './types';

const P = PERMISSIONS.gate.visitors;

export function MovesScreen() {
  return (
    <DailyScreen titleKey="gate.daily.moves.title" perm={P.view} testId="gate-moves">
      <MovesBody />
    </DailyScreen>
  );
}

function MovesBody() {
  const { t } = useT();
  const moves = useFeature('moves');
  const renos = useFeature('renovations');
  const [tab, setTab] = useState<'moves' | 'renovations'>(moves === false ? 'renovations' : 'moves');
  const tabs = [
    ...(moves !== false ? [{ key: 'moves' as const, label: t('gate.daily.moves.moves') }] : []),
    ...(renos !== false ? [{ key: 'renovations' as const, label: t('gate.daily.moves.renovations') }] : []),
  ];
  if (!tabs.length)
    return (
      <p role="status" className="g-tone-muted rounded-2xl p-4" data-testid="gate-daily-hidden">
        {t('gate.daily.hiddenPlan')}
      </p>
    );
  const current = tabs.some(x => x.key === tab) ? tab : tabs[0].key;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Tabs label={t('gate.daily.moves.title')} value={current} onChange={setTab} tabs={tabs} />
      {current === 'moves' ? <MoveList /> : <RenovationList />}
    </div>
  );
}

function MoveList() {
  const { t } = useT();
  const list = useCachedList<MoveItem[]>('moves', () => gateDailyService.moves(), { needsFresh: true });
  const [notice, setNotice] = useState<MessageKey | null>(null);
  const rows = list.data ?? [];
  return (
    <>
      {notice && <SavedNote keyName={notice} />}
      <SourceNote source={list.source} at={list.at} />
      <ErrorNote
        error={list.error ? { key: dailyCodeKey(list.error.code), requestId: list.error.requestId } : null}
      />
      {list.source === 'loading' ? (
        <p>{t('gate.daily.loading')}</p>
      ) : list.source === 'locked' ? null : rows.length === 0 ? (
        <p data-testid="gate-moves-empty">{t('gate.daily.moves.empty')}</p>
      ) : (
        <ul className="flex min-w-0 flex-col gap-[var(--g-gap)]" aria-label={t('gate.daily.moves.moves')}>
          {rows.map(m => (
            <MoveRow
              key={m.id}
              move={m}
              onDone={k => {
                setNotice(k);
                void list.reload();
              }}
            />
          ))}
        </ul>
      )}
    </>
  );
}

function MoveRow({ move, onDone }: { move: MoveItem; onDone: (k: MessageKey) => void }) {
  const { t } = useT();
  const online = useOnline();
  const canEdit = useGatePermission(P.edit);
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  const keys = useActionKey();
  const [error, setError] = useState<ShownError | null>(null);
  const [busy, setBusy] = useState(false);
  const starting = move.status === 'APPROVED';

  const send = async () => {
    setError(null);
    let gatePassCode: string | null = null;
    if (starting) {
      gatePassCode = normaliseMoveCode(code);
      if (!gatePassCode) return setError({ key: 'gate.daily.moves.err.code' });
    }
    setBusy(true);
    try {
      if (starting) {
        const body = { gatePassCode: gatePassCode!, version: move.version };
        await gateDailyService.moveStart(move.id, body, keys.keyFor(`move.start:${move.id}`, body));
      } else {
        const body = { ...(note.trim() ? { note: note.trim() } : {}), version: move.version };
        await gateDailyService.moveComplete(move.id, body, keys.keyFor(`move.complete:${move.id}`, body));
      }
      keys.done();
      setOpen(false);
      onDone(starting ? 'gate.daily.moves.started' : 'gate.daily.moves.completed');
    } catch (e) {
      const f = failureOf(e);
      setError({
        key: f.code === 'OFFLINE' ? 'gate.daily.onlineOnly' : dailyCodeKey(f.code),
        requestId: f.requestId,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Row testId="gate-move-row">
      <div className="min-w-0 flex-1 basis-[12rem]">
        <p className="text-[1.25rem] font-semibold break-words">
          {move.type === 'MOVE_IN' ? `⇤ ${t('gate.daily.moves.in')}` : `⇥ ${t('gate.daily.moves.out')}`} ·{' '}
          {move.unitLabel}
        </p>
        <p className="text-[var(--g-muted)] break-words">
          {move.slotStart}–{move.slotEnd}
          {move.liftLabel && ` · ${move.liftLabel}`}
          {move.vehicleNumber && ` · ${move.vehicleNumber}`}
          {move.moverCompany && ` · ${move.moverCompany}`}
          {move.helperCount ? ` · ${t('gate.daily.moves.helpers', { count: move.helperCount })}` : ''}
        </p>
        {move.itemsNote && <p className="break-words">{move.itemsNote}</p>}
      </div>
      <span className={`g-chip ${starting ? '' : 'g-tone-blue'}`}>
        {starting ? `◷ ${t('gate.daily.moves.approved')}` : `▶ ${t('gate.daily.moves.inProgress')}`}
      </span>
      {canEdit && !open && (
        <button
          type="button"
          className="g-btn min-w-[8rem]"
          disabled={!online}
          onClick={() => {
            setError(null);
            setOpen(true);
          }}
        >
          {starting ? t('gate.daily.moves.start') : t('gate.daily.moves.complete')}
        </button>
      )}
      {canEdit && !online && <p className="w-full text-[var(--g-muted)]">{t('gate.daily.onlineOnly')}</p>}
      {open && (
        <div className="flex w-full min-w-0 flex-col gap-3" data-testid="gate-move-form">
          {starting ? (
            <Field
              id={`mv-code-${move.id}`}
              label={t('gate.daily.moves.code')}
              value={code}
              onChange={setCode}
              maxLength={8}
            />
          ) : (
            <Field
              id={`mv-note-${move.id}`}
              label={`${t('gate.daily.moves.note')} ${t('gate.visitor.optional')}`}
              value={note}
              onChange={setNote}
              maxLength={300}
            />
          )}
          <ErrorNote error={error} />
          <div className="flex flex-wrap gap-[var(--g-gap)]">
            <button
              type="button"
              className="g-btn g-btn-primary min-w-[10rem]"
              disabled={busy || !online}
              onClick={() => void send()}
            >
              {starting ? t('gate.daily.moves.startSave') : t('gate.daily.moves.completeSave')}
            </button>
            <button type="button" className="g-btn" onClick={() => setOpen(false)}>
              {t('gate.visitor.cancel')}
            </button>
          </div>
        </div>
      )}
      {!open && <ErrorNote error={error} />}
    </Row>
  );
}

function RenovationList() {
  const { t } = useT();
  const list = useCachedList<RenovationItem[]>('renovations', () => gateDailyService.renovations(), {
    needsFresh: true,
  });
  const rows = list.data ?? [];
  return (
    <>
      <SourceNote source={list.source} at={list.at} />
      <ErrorNote
        error={list.error ? { key: dailyCodeKey(list.error.code), requestId: list.error.requestId } : null}
      />
      {list.source === 'loading' ? (
        <p>{t('gate.daily.loading')}</p>
      ) : list.source === 'locked' ? null : rows.length === 0 ? (
        <p data-testid="gate-renovations-empty">{t('gate.daily.moves.noRenovations')}</p>
      ) : (
        <ul
          className="flex min-w-0 flex-col gap-[var(--g-gap)]"
          aria-label={t('gate.daily.moves.renovations')}
        >
          {rows.map(r => (
            <Row key={r.id} testId="gate-renovation-row">
              <div className="min-w-0 flex-1 basis-[12rem]">
                <p className="text-[1.25rem] font-semibold break-words">
                  🛠 {r.unitLabel} · {r.contractorName ?? '–'}
                  {r.contractorCompany && ` (${r.contractorCompany})`}
                </p>
                <p className="text-[var(--g-muted)] break-words">
                  {r.dailyStartTime ?? '–'}–{r.dailyEndTime ?? '–'}
                  {r.workerCount ? ` · ${t('gate.daily.moves.workers', { count: r.workerCount })}` : ''}
                  {r.contractorMobile && ` · ${maskMobile(r.contractorMobile) ?? r.contractorMobile}`}
                </p>
                {r.conditions && <p className="break-words">{r.conditions}</p>}
              </div>
              {r.status === 'SUSPENDED' ? (
                <span className="g-chip g-tone-red">⛔ {t('gate.daily.moves.suspended')}</span>
              ) : (
                <span className="g-chip g-tone-ok">✓ {t('gate.daily.moves.allowed')}</span>
              )}
            </Row>
          ))}
        </ul>
      )}
    </>
  );
}
