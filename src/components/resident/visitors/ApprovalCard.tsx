'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import { cx } from '@/components/ui/cx';
import { PERMISSIONS } from '@/constants/permissions';
import { usePermission } from '@/hooks/usePermission';
import { ApiError } from '@/lib/apiClient';
import { useT, type MessageKey } from '@/lib/i18n';
import { useAppConfig } from '@/lib/resident/appConfig';
import { useOnline } from '@/lib/resident/online';
import { requestPushPrompt } from '@/lib/resident/pwa/push';
import { residentHref } from '@/lib/resident/routes';
import { residentVisitorsService as svc } from '@/services/residentVisitors.service';
import type { MyVisit } from '@/types/residentVisitors';
import { NeedsInternet } from '../states/States';
import { VisitorPhoto, clock, timeText, useSecondsLeft, useSocietyZone } from './common';

/**
 * Visitor approval card (spec 25 section 6.4; client-only state). The decision routes and their errors belong to module
 * 17: `409 VISITOR_ALREADY_DECIDED` (another member decided; `errors[0].decidedByName`) and `409 APPROVAL_TIMED_OUT`.
 */
export type CardState =
  | { kind: 'PENDING'; error?: boolean }
  | { kind: 'SENDING_ALLOW' }
  | { kind: 'SENDING_DENY'; leave?: boolean }
  | { kind: 'DECIDED_ALLOWED'; by: string | null; at: string | null }
  | { kind: 'DECIDED_DENIED'; by: string | null; at: string | null; leave?: boolean }
  | { kind: 'DECIDED_OTHER'; by: string | null; status: string }
  | { kind: 'EXPIRED' }
  | { kind: 'CANCELLED' };

/** The reason sent with "Leave at gate" (module 17 has no own decision for it: a deny with this note; see README). */
export const LEAVE_AT_GATE_REASON = 'LEAVE_AT_GATE: please keep the parcel at the gate';

/** The card state the server's visit stands for (on load and on every poll). */
export function stateOf(v: MyVisit, now = Date.now()): CardState {
  if (v.status === 'WAITING')
    return v.approvalExpiresAt && Date.parse(v.approvalExpiresAt) <= now
      ? { kind: 'EXPIRED' }
      : { kind: 'PENDING' };
  if (v.status === 'TIMED_OUT') return { kind: 'EXPIRED' };
  if (v.status === 'CANCELLED') return { kind: 'CANCELLED' };
  if (v.status === 'DENIED')
    return {
      kind: 'DECIDED_DENIED',
      by: v.decidedByName,
      at: v.decidedAt,
      leave: !!v.decisionNote?.startsWith('LEAVE_AT_GATE'),
    };
  return { kind: 'DECIDED_ALLOWED', by: v.decidedByName, at: v.decidedAt };
}

/** The state after a failed decision. */
export function stateAfterError(e: unknown): CardState {
  if (e instanceof ApiError && e.code === 'APPROVAL_TIMED_OUT') return { kind: 'EXPIRED' };
  if (e instanceof ApiError && e.code === 'VISITOR_ALREADY_DECIDED') {
    const d = e.errors?.[0] as { message?: string; decidedByName?: string | null } | undefined;
    return { kind: 'DECIDED_OTHER', by: d?.decidedByName ?? null, status: d?.message ?? 'DECIDED' };
  }
  return { kind: 'PENDING', error: true };
}

/** The card state after a poll answered `v` while the card showed `s`. */
export function fromPoll(s: CardState, v: MyVisit): CardState {
  if (s.kind !== 'PENDING') return s;
  const next = stateOf(v);
  return next.kind === 'DECIDED_ALLOWED' || next.kind === 'DECIDED_DENIED'
    ? { kind: 'DECIDED_OTHER', by: next.by, status: v.status }
    : next;
}

export function ApprovalCard({
  visit,
  variant = 'card',
  onDecided,
}: {
  visit: MyVisit;
  /** `page`: the full-screen approval page (optional deny reason, "Always allow"). */
  variant?: 'card' | 'page';
  onDecided?: (v: MyVisit | null) => void;
}) {
  const { t, locale } = useT();
  const zone = useSocietyZone();
  const toast = useToast();
  const online = useOnline();
  const { config } = useAppConfig();
  const canApprove = usePermission(PERMISSIONS.resident.visitors.approve);
  const [raw, setState] = useState<CardState>(() => stateOf(visit));
  const [seen, setSeen] = useState(visit);
  const [reason, setReason] = useState('');
  // a poll brought news from the server: someone else decided, or the gate timed it out
  if (seen !== visit) {
    setSeen(visit);
    setState(s => fromPoll(s, visit));
  }
  const left = useSecondsLeft(raw.kind === 'PENDING' ? visit.approvalExpiresAt : null);
  const state: CardState = raw.kind === 'PENDING' && left === 0 ? { kind: 'EXPIRED' } : raw;

  const decide = async (kind: 'allow' | 'deny' | 'leave') => {
    setState(
      kind === 'allow' ? { kind: 'SENDING_ALLOW' } : { kind: 'SENDING_DENY', leave: kind === 'leave' },
    );
    try {
      const v =
        kind === 'allow'
          ? await svc.approve(visit.id)
          : await svc.deny(visit.id, kind === 'leave' ? LEAVE_AT_GATE_REASON : reason.trim() || undefined);
      setState(stateOf(v));
      if (kind === 'allow') void requestPushPrompt('VISITOR_APPROVAL');
      toast.show(
        kind === 'allow'
          ? t('visitors.approval.allowedToast', { name: visit.visitor.name })
          : kind === 'leave'
            ? t('visitors.approval.leaveToast')
            : t('visitors.approval.deniedToast', { name: visit.visitor.name }),
      );
      onDecided?.(v);
    } catch (e) {
      const next = stateAfterError(e);
      setState(next);
      if (next.kind === 'PENDING') toast.show(t('visitors.approval.error'), 'error');
      else onDecided?.(null);
    }
  };

  const guardPhone = config?.society?.contactPhone ?? null;
  const isDelivery = visit.visitorType === 'DELIVERY';
  const leaveAllowed = isDelivery && !!config?.features.deliveries;
  const sending = state.kind === 'SENDING_ALLOW' || state.kind === 'SENDING_DENY';
  const page = variant === 'page';

  return (
    <article
      aria-label={t('visitors.approval.cardLabel', { name: visit.visitor.name })}
      data-testid="approval-card"
      data-state={state.kind}
      className={cx('glass flex flex-col gap-3 p-4', page && 'sm:p-6')}
    >
      <div className="flex items-start gap-3">
        <VisitorPhoto
          entryId={visit.id}
          hasPhoto={visit.hasPhoto}
          name={visit.visitor.name}
          size={page ? 88 : 56}
        />
        <div className="min-w-0 flex-1">
          <h3 className={cx('font-bold', page ? 'text-[22px]' : 'text-[16.5px]')}>{visit.visitor.name}</h3>
          <p className="text-[13.5px] text-muted">
            {t('visitors.type', { type: visit.visitorType })}
            {visit.purpose ? ` · ${visit.purpose}` : ''}
            {visit.guestCount > 1 ? ` · ${t('visitors.guests', { count: visit.guestCount })}` : ''}
          </p>
          <p className="text-[13px] text-muted">
            {visit.entryGate?.name ? `${visit.entryGate.name} · ` : ''}
            {visit.unitLabel ?? ''}
            {visit.vehicleNumber ? ` · ${visit.vehicleNumber}` : ''}
          </p>
          {visit.visitor.visitCount > 1 && (
            <p className="text-[12.5px] text-muted">
              {t('visitors.visitCount', { count: visit.visitor.visitCount })}
            </p>
          )}
        </div>
        {state.kind === 'PENDING' && left !== null && (
          <span
            className="shrink-0 rounded-full bg-[#fbe9c6] px-2.5 py-1 font-mono text-[13px] font-bold text-[#7a4b00]"
            aria-label={t('visitors.approval.timeLeft', { time: clock(left) })}
            role="timer"
          >
            {clock(left)}
          </span>
        )}
      </div>

      <Outcome state={state} t={t} locale={locale} zone={zone} />

      {(state.kind === 'PENDING' || sending) &&
        (canApprove ? (
          <>
            {page && (
              <Input
                label={t('visitors.approval.reason')}
                maxLength={200}
                value={reason}
                onChange={e => setReason(e.target.value)}
              />
            )}
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <Button
                disabled={!online || sending}
                loading={state.kind === 'SENDING_ALLOW'}
                onClick={() => decide('allow')}
              >
                {t('visitors.approval.allow')}
              </Button>
              <Button
                variant="danger-soft"
                disabled={!online || sending}
                loading={state.kind === 'SENDING_DENY' && !state.leave}
                onClick={() => decide('deny')}
              >
                {t('visitors.approval.deny')}
              </Button>
              {leaveAllowed && (
                <Button
                  variant="glass"
                  disabled={!online || sending}
                  loading={state.kind === 'SENDING_DENY' && !!state.leave}
                  onClick={() => decide('leave')}
                >
                  {t('visitors.approval.leave')}
                </Button>
              )}
              {guardPhone && <CallGuard phone={guardPhone} />}
            </div>
            {!online && <NeedsInternet />}
          </>
        ) : (
          <>
            <p className="text-[13.5px] text-muted">{t('visitors.approval.askPrimary')}</p>
            {guardPhone && <CallGuard phone={guardPhone} />}
          </>
        ))}
      {state.kind === 'EXPIRED' && guardPhone && <CallGuard phone={guardPhone} />}
      {!page && state.kind === 'PENDING' && (
        <Link
          className="text-[13px] font-semibold underline"
          href={residentHref(`/visitors/approval/${visit.id}`)}
        >
          {t('visitors.approval.open')}
        </Link>
      )}
    </article>
  );
}

function CallGuard({ phone }: { phone: string }) {
  const { t } = useT();
  return (
    <a
      href={`tel:${phone.replace(/[^\d+]/g, '')}`}
      className="inline-flex min-h-[40px] items-center justify-center rounded-full bg-white/70 px-4 text-[14px] font-semibold text-ink hover:bg-white"
    >
      {t('visitors.approval.callGuard')}
    </a>
  );
}

function Outcome({
  state,
  t,
  locale,
  zone,
}: {
  state: CardState;
  t: ReturnType<typeof useT>['t'];
  locale: string;
  zone: string;
}) {
  const by = (who: string | null, at: string | null, key: MessageKey, anon: MessageKey) =>
    who ? t(key, { name: who, time: timeText(at, locale, zone) }) : t(anon);
  switch (state.kind) {
    case 'PENDING':
      return state.error ? (
        <Alert tone="bad">{t('visitors.approval.error')}</Alert>
      ) : (
        <Chip tone="warn" className="self-start">
          {t('visitors.approval.waiting')}
        </Chip>
      );
    case 'DECIDED_ALLOWED':
      return (
        <Alert tone="ok">
          {by(state.by, state.at, 'visitors.approval.allowedBy', 'visitors.approval.allowed')}
        </Alert>
      );
    case 'DECIDED_DENIED':
      return state.leave ? (
        <Alert tone="info">{t('visitors.approval.leftAtGate')}</Alert>
      ) : (
        <Alert tone="bad">
          {by(state.by, state.at, 'visitors.approval.deniedBy', 'visitors.approval.denied')}
        </Alert>
      );
    case 'DECIDED_OTHER':
      return (
        <Alert tone="info">
          {state.by
            ? t('visitors.approval.otherDecided', { name: state.by, status: state.status })
            : t('visitors.approval.otherDecidedAnon', { status: state.status })}
        </Alert>
      );
    case 'EXPIRED':
      return <Alert tone="warn">{t('visitors.approval.expired')}</Alert>;
    case 'CANCELLED':
      return <Alert tone="info">{t('visitors.approval.cancelled')}</Alert>;
    default:
      return null;
  }
}
