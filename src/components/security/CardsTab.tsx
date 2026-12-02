'use client';
import { useState } from 'react';
import { FlatPicker, FormDialog, Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useLoad } from '@/hooks/useLoad';
import { inr } from '@/lib/money';
import { securityService } from '@/services/security.service';
import type { AccessCard, CardInput, CardStatus, HolderType } from '@/types/security';
import { LoadState, Pager, Table, td, tr } from '@/components/visitors/common';
import { fieldErrorsOf, gateError } from '@/components/visitors/format';
import { CARD_LABEL, CARD_TONE, HOLDER_LABEL, toPaise } from './format';

export interface CardForm {
  cardNumber: string;
  rfidUid: string;
  holderType: HolderType;
  holderName: string;
  unitId: number | null;
  unitLabel: string;
  deposit: string;
  validUntil: string;
  replacesCardId: string;
}

/** BR-17-53 and BR-17-54 checks; returns the body or the field errors. */
export function cardBody(f: CardForm): { body?: CardInput; errors: Record<string, string> } {
  const e: Record<string, string> = {};
  const cardNumber = f.cardNumber.trim().toUpperCase();
  const rfid = f.rfidUid.trim().toUpperCase();
  if (!/^[A-Z0-9-]{3,32}$/.test(cardNumber))
    e.cardNumber = 'Card number: 3 to 32 letters, digits or hyphens.';
  if (rfid && !/^[0-9A-F]{8,32}$/.test(rfid)) e.rfidUid = 'RFID: 8 to 32 hex characters.';
  if (f.holderName.trim().length < 2 || f.holderName.trim().length > 120)
    e.holderName = 'Name: 2 to 120 characters.';
  if (f.holderType === 'RESIDENT' && !f.unitId) e.unitId = 'Choose the flat of the resident.';
  let depositPaise: number | undefined;
  if (f.deposit.trim() !== '') {
    const p = toPaise(f.deposit);
    if (p == null || (p !== 0 && (p < 100 || p > 100000000)))
      e.depositPaise = 'Deposit: 0, or ₹1 to ₹10,00,000.';
    else depositPaise = p;
    if (p && !f.unitId) e.depositPaise = 'A deposit needs a flat.';
  }
  if (Object.keys(e).length) return { errors: e };
  return {
    errors: {},
    body: {
      cardNumber,
      ...(rfid ? { rfidUid: rfid } : {}),
      holderType: f.holderType,
      holderName: f.holderName.trim(),
      ...(f.unitId ? { unitId: f.unitId } : {}),
      ...(depositPaise !== undefined ? { depositPaise } : {}),
      ...(f.validUntil ? { validUntil: f.validUntil } : {}),
      ...(f.replacesCardId ? { replacesCardId: Number(f.replacesCardId) } : {}),
    },
  };
}

/** "₹500 deposit will be billed to B-1203" (spec 11.3). */
export function depositPreview(f: CardForm): string | null {
  if (!f.unitId) return null;
  const p = f.deposit.trim() === '' ? null : toPaise(f.deposit);
  if (p === 0) return `No deposit for ${f.unitLabel}.`;
  if (p == null) return `The society's card deposit will be billed to ${f.unitLabel}.`;
  return `${inr(p)} deposit will be billed to ${f.unitLabel}.`;
}

function IssueCardDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const lost = useLoad(
    () => securityService.cards({ status: 'LOST', limit: 100 }).catch(() => null),
    'lost-cards',
  );
  const [f, setF] = useState<CardForm>({
    cardNumber: '',
    rfidUid: '',
    holderType: 'RESIDENT',
    holderName: '',
    unitId: null,
    unitLabel: '',
    deposit: '',
    validUntil: '',
    replacesCardId: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (p: Partial<CardForm>) => setF(prev => ({ ...prev, ...p }));
  const preview = depositPreview(f);
  return (
    <FormDialog
      title="Issue card"
      submitLabel="Issue card"
      wide
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const r = cardBody(f);
        setErrors(r.errors);
        if (!r.body) return { error: 'Check the highlighted fields.' };
        try {
          const c = await securityService.issueCard(r.body);
          return {
            message:
              c.status === 'PENDING_DEPOSIT'
                ? `Card ${c.cardNumber} waits for the ${inr(c.depositPaise)} deposit.`
                : `Card ${c.cardNumber} issued`,
          };
        } catch (err) {
          setErrors(fieldErrorsOf(err));
          return { error: gateError(err) };
        }
      }}
    >
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Input
          label="Card number"
          value={f.cardNumber}
          onChange={e => set({ cardNumber: e.target.value })}
          error={errors.cardNumber}
          required
        />
        <Input
          label="RFID (optional)"
          value={f.rfidUid}
          onChange={e => set({ rfidUid: e.target.value })}
          error={errors.rfidUid}
        />
        <Select
          label="Holder"
          value={f.holderType}
          onChange={e => set({ holderType: e.target.value as HolderType })}
          options={(['RESIDENT', 'STAFF', 'VENDOR', 'OTHER'] as HolderType[]).map(h => ({
            value: h,
            label: HOLDER_LABEL[h],
          }))}
        />
        <Input
          label="Holder name"
          value={f.holderName}
          onChange={e => set({ holderName: e.target.value })}
          error={errors.holderName}
          required
        />
      </div>
      <FlatPicker
        value={f.unitId}
        onChange={(id, label) => set({ unitId: id, unitLabel: label })}
        error={errors.unitId}
      />
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Input
          label="Deposit in rupees (optional)"
          inputMode="decimal"
          value={f.deposit}
          onChange={e => set({ deposit: e.target.value })}
          error={errors.depositPaise}
          hint="Empty: the society's default deposit when a flat is chosen."
        />
        <Input
          label="Valid until (optional)"
          type="date"
          value={f.validUntil}
          onChange={e => set({ validUntil: e.target.value })}
        />
      </div>
      {(lost.data?.items.length ?? 0) > 0 && (
        <Select
          label="Replaces a lost card (optional)"
          value={f.replacesCardId}
          onChange={e => set({ replacesCardId: e.target.value })}
          options={[
            { value: '', label: 'None' },
            ...(lost.data?.items ?? []).map(c => ({
              value: String(c.id),
              label: `${c.cardNumber} · ${c.holderName}`,
            })),
          ]}
        />
      )}
      {preview && (
        <p
          className="mb-2 rounded-xl bg-white/60 p-2.5 text-[14px] font-semibold"
          data-testid="deposit-preview"
        >
          {preview}
        </p>
      )}
    </FormDialog>
  );
}

type Action = 'block' | 'unblock' | 'return' | 'lost' | 'cancel';

function CardActionDialog({
  card,
  action,
  onClose,
  onDone,
}: {
  card: AccessCard;
  action: Action;
  onClose: () => void;
  onDone: () => void;
}) {
  const [text, setText] = useState('');
  const [deduction, setDeduction] = useState('');
  const [charge, setCharge] = useState(false);
  const [fee, setFee] = useState('');
  const title = {
    block: 'Block card',
    unblock: 'Unblock card',
    return: 'Card returned',
    lost: 'Report lost',
    cancel: 'Cancel card',
  }[action];
  return (
    <FormDialog
      title={`${title} ${card.cardNumber}`}
      submitLabel={title}
      variant={action === 'unblock' || action === 'return' ? 'primary' : 'danger'}
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const t = text.trim();
        const v = card.version;
        if (action !== 'unblock' && (t.length < 5 || t.length > 300))
          return { error: 'Write at least 5 characters.' };
        try {
          if (action === 'block') await securityService.blockCard(card.id, { reason: t, version: v });
          if (action === 'unblock') await securityService.unblockCard(card.id, { version: v });
          if (action === 'cancel') await securityService.cancelCard(card.id, { reason: t, version: v });
          if (action === 'return') {
            const d = deduction.trim() ? toPaise(deduction) : 0;
            if (d == null || d > card.depositPaise)
              return { error: 'The deduction is more than the deposit.' };
            await securityService.returnCard(card.id, {
              ...(d ? { deductionPaise: d } : {}),
              reason: t,
              version: v,
            });
          }
          if (action === 'lost') {
            const p = charge ? toPaise(fee) : null;
            if (charge && (p == null || p > 1000000)) return { error: 'Enter a fee up to ₹10,000.' };
            await securityService.reportCardLost(card.id, {
              note: t,
              ...(charge && p != null ? { chargeReplacementFee: true, replacementFeePaise: p } : {}),
              version: v,
            });
          }
          return { message: `${title}: done` };
        } catch (e) {
          return { error: gateError(e) };
        }
      }}
    >
      {action !== 'unblock' && (
        <Input
          label={action === 'lost' ? 'Note' : 'Reason'}
          value={text}
          onChange={e => setText(e.target.value)}
          required
        />
      )}
      {action === 'return' && card.depositPaise > 0 && (
        <Input
          label="Deduction for damage in rupees (optional)"
          inputMode="decimal"
          value={deduction}
          onChange={e => setDeduction(e.target.value)}
          hint={`The rest of the ${inr(card.depositPaise)} deposit is refunded.`}
        />
      )}
      {action === 'lost' && (
        <>
          {card.depositPaise > 0 && (
            <p className="mb-2 text-[13.5px] text-muted">The {inr(card.depositPaise)} deposit is kept.</p>
          )}
          {card.unitId && (
            <Checkbox
              label="Charge a replacement fee to the flat"
              checked={charge}
              onChange={e => setCharge(e.target.checked)}
            />
          )}
          {charge && (
            <Input
              label="Fee in rupees"
              inputMode="decimal"
              value={fee}
              onChange={e => setFee(e.target.value)}
            />
          )}
        </>
      )}
    </FormDialog>
  );
}

type StatusKey = CardStatus | 'ALL';

/** Access cards tab (spec 11.3, 8.14.1, 8.14.2). */
export function CardsTab({
  canCreate,
  canEdit,
  canDelete,
}: {
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const [status, setStatus] = useState<StatusKey>('ALL');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [issuing, setIssuing] = useState(false);
  const [acting, setActing] = useState<{ card: AccessCard; action: Action } | null>(null);
  const query = { status: status === 'ALL' ? undefined : status, q: q.trim() || undefined, page, limit: 20 };
  const load = useLoad(() => securityService.cards(query), JSON.stringify(query));
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <Segments
          label="Card status"
          options={[
            { key: 'ALL' as const, label: 'All' },
            { key: 'ISSUED' as const, label: 'Issued' },
            { key: 'PENDING_DEPOSIT' as const, label: 'Deposit pending' },
            { key: 'BLOCKED' as const, label: 'Blocked' },
            { key: 'LOST' as const, label: 'Lost' },
            { key: 'RETURNED' as const, label: 'Returned' },
          ]}
          value={status}
          onChange={k => {
            setStatus(k);
            setPage(1);
          }}
        />
        {canCreate && <Button onClick={() => setIssuing(true)}>Issue card</Button>}
      </div>
      <Input
        label="Search"
        type="search"
        placeholder="Card number or holder"
        value={q}
        onChange={e => {
          setQ(e.target.value);
          setPage(1);
        }}
      />
      <LoadState
        load={load}
        feature="Access cards and the key register"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: 'No cards',
          action: canCreate ? <Button onClick={() => setIssuing(true)}>Issue card</Button> : undefined,
        }}
      >
        {data => (
          <>
            <Table caption="Access cards" head={['Card', 'Holder', 'Flat', 'Deposit', 'Status', '']}>
              {data.items.map(c => (
                <tr key={c.id} className={tr}>
                  <td className={td}>
                    <span className="block font-semibold">{c.cardNumber}</span>
                    <span className="block text-[12.5px] text-muted">{c.zoneNames.join(', ')}</span>
                  </td>
                  <td className={td}>
                    {c.holderName}
                    <span className="block text-[12.5px] text-muted">{HOLDER_LABEL[c.holderType]}</span>
                  </td>
                  <td className={td}>{c.unitLabel ?? '-'}</td>
                  <td className={td}>{c.depositPaise ? inr(c.depositPaise) : '-'}</td>
                  <td className={td}>
                    <Chip tone={CARD_TONE[c.status]}>{CARD_LABEL[c.status]}</Chip>
                  </td>
                  <td className={`${td} whitespace-nowrap text-right`}>
                    {canEdit && c.status === 'ISSUED' && (
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => setActing({ card: c, action: 'block' })}
                      >
                        Block
                      </Button>
                    )}
                    {canEdit && c.status === 'BLOCKED' && (
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => setActing({ card: c, action: 'unblock' })}
                      >
                        Unblock
                      </Button>
                    )}
                    {canEdit && (c.status === 'ISSUED' || c.status === 'BLOCKED') && (
                      <>
                        <Button
                          size="xs"
                          variant="glass"
                          onClick={() => setActing({ card: c, action: 'return' })}
                        >
                          Return
                        </Button>{' '}
                        <Button
                          size="xs"
                          variant="danger-soft"
                          onClick={() => setActing({ card: c, action: 'lost' })}
                        >
                          Lost
                        </Button>
                      </>
                    )}
                    {canDelete && c.status === 'PENDING_DEPOSIT' && (
                      <Button
                        size="xs"
                        variant="danger-soft"
                        onClick={() => setActing({ card: c, action: 'cancel' })}
                      >
                        Cancel
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
            <Pager page={page} totalPages={data.totalPages} onPage={setPage} label="Pages of cards" />
          </>
        )}
      </LoadState>
      {issuing && (
        <IssueCardDialog
          onClose={() => setIssuing(false)}
          onDone={() => {
            setIssuing(false);
            load.reload();
          }}
        />
      )}
      {acting && (
        <CardActionDialog
          card={acting.card}
          action={acting.action}
          onClose={() => setActing(null)}
          onDone={() => {
            setActing(null);
            load.reload();
          }}
        />
      )}
    </div>
  );
}
