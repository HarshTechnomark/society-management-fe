'use client';
/**
 * F07 Delivery and Parcel Register (spec 27 11.2, BR-27-53, BR-27-60). Tabs: parcels at the gate (server list or its
 * stored copy, plus receives not sent yet) and Receive. Collect with the 4-digit code and return to courier act on a
 * row. Every write goes through the engine as `DELIVERY_*` (outbox first); a parcel received offline is collected or
 * returned through `targetClientEventId` (BR-27-23).
 */
import { useMemo, useState } from 'react';
import { PERMISSIONS } from '@/constants/permissions';
import { useGateEngine } from '@/lib/gate/GateProvider';
import { useT } from '@/lib/i18n';
import { gateDailyService } from '@/services/gate/daily.service';
import { useGatePermission } from '../home/hooks';
import { useUnits } from '../visitors/useUnits';
import { CollectPanel, ReceiveForm, ReturnPanel } from './DeliveryForms';
import { ResendNote, useResendSource } from '../records/useResendSource';
import { DailyScreen, ErrorNote, Row, SavedNote, SourceNote, Tabs, useClock } from './DailyScreen';
import { dailyCodeKey } from './errorText';
import { useOutbox } from './hooks';
import { useCachedList } from './listCache';
import { mergeParcels, type ParcelRow } from './rules';
import type { DeliveryRow } from './types';
import type { MessageKey } from '@/lib/i18n';

const P = PERMISSIONS.gate.deliveries;
type Tab = 'list' | 'receive';

export function DeliveryScreen() {
  return (
    <DailyScreen
      titleKey="gate.daily.delivery.title"
      feature="parcelRoom"
      perm={P.view}
      testId="gate-delivery"
    >
      <DeliveryBody />
    </DailyScreen>
  );
}

function DeliveryBody() {
  const { t } = useT();
  const canCreate = useGatePermission(P.create);
  const canEdit = useGatePermission(P.edit);
  const [tab, setTab] = useState<Tab>('list');
  // BR-27-31: "Edit and resubmit" of a refused parcel opens the Receive form prefilled
  const resend = useResendSource('DELIVERY_RECEIVE');
  const [resendShown, setResendShown] = useState<string | null>(null);
  if (resend.source && canCreate && resendShown !== resend.source.clientEventId) {
    setResendShown(resend.source.clientEventId);
    setTab('receive');
  }
  const [acting, setActing] = useState<{ row: ParcelRow; kind: 'collect' | 'return' } | null>(null);
  const [notice, setNotice] = useState<MessageKey | null>(null);
  const engine = useGateEngine();
  const { units } = useUnits();
  const outbox = useOutbox();
  const list = useCachedList<DeliveryRow[]>('deliveries', () =>
    gateDailyService.deliveries().then(r => r.data),
  );
  const time = useClock();
  const [q, setQ] = useState('');

  const rows = useMemo(
    () =>
      mergeParcels({
        server: list.data ?? [],
        outbox: outbox.items,
        unitLabels: new Map(units.map(u => [u.id, u.label])),
        since: list.at,
      }),
    [list.data, list.at, outbox.items, units],
  );
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return rows;
    return rows.filter(
      r =>
        r.unitLabel.toLowerCase().includes(s) ||
        r.courierName.toLowerCase().includes(s) ||
        (r.recipientName ?? '').toLowerCase().includes(s),
    );
  }, [rows, q]);

  const done = (key: MessageKey) => {
    resend.done();
    setNotice(key);
    setActing(null);
    setTab('list');
    outbox.refresh();
    void list.reload();
  };

  if (acting)
    return acting.kind === 'collect' ? (
      <CollectPanel row={acting.row} onDone={done} onCancel={() => setActing(null)} />
    ) : (
      <ReturnPanel row={acting.row} onDone={done} onCancel={() => setActing(null)} />
    );

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Tabs
        label={t('gate.daily.delivery.title')}
        value={tab}
        onChange={k => {
          setNotice(null);
          setTab(k);
        }}
        tabs={[
          { key: 'list', label: t('gate.daily.delivery.atGate', { count: rows.length }) },
          ...(canCreate ? [{ key: 'receive' as const, label: t('gate.daily.delivery.receive') }] : []),
        ]}
      />
      {resend.probe}
      {notice && <SavedNote keyName={notice} />}
      {tab === 'receive' && canCreate ? (
        <>
          <ResendNote source={resend.source} />
          <ReceiveForm units={units} engine={engine} onDone={done} source={resend.source} />
        </>
      ) : (
        <>
          <SourceNote source={list.source} at={list.at} />
          <ErrorNote
            error={
              list.error ? { key: dailyCodeKey(list.error.code), requestId: list.error.requestId } : null
            }
          />
          <input
            type="search"
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder={t('gate.daily.delivery.search')}
            aria-label={t('gate.daily.delivery.search')}
            className="g-btn w-full max-w-md min-w-0 justify-start text-left font-normal"
          />
          {list.source === 'loading' ? (
            <p>{t('gate.daily.loading')}</p>
          ) : shown.length === 0 ? (
            <p data-testid="gate-delivery-empty">{t('gate.daily.delivery.empty')}</p>
          ) : (
            <ul
              className="flex min-w-0 flex-col gap-[var(--g-gap)]"
              aria-label={t('gate.daily.delivery.title')}
            >
              {shown.map(r => (
                <Row key={r.key} testId="gate-delivery-row">
                  <div className="min-w-0 flex-1 basis-[12rem]">
                    <p className="text-[1.25rem] font-semibold break-words">
                      {r.unitLabel} · {r.courierName}
                    </p>
                    <p className="text-[var(--g-muted)] break-words">
                      {t('gate.daily.delivery.rowInfo', { count: r.packageCount, time: time(r.receivedAt) })}
                      {r.shelfLabel && ` · ${t('gate.daily.delivery.shelf', { shelf: r.shelfLabel })}`}
                      {r.recipientName && ` · ${r.recipientName}`}
                    </p>
                  </div>
                  {r.isPerishable && (
                    <span className="g-chip g-tone-amber">❄ {t('gate.daily.delivery.perishable')}</span>
                  )}
                  {r.local && <span className="g-chip g-tone-amber">◷ {t('gate.inside.notSent')}</span>}
                  {canEdit && (
                    <div className="flex flex-wrap gap-[var(--g-gap)]">
                      <button
                        type="button"
                        className="g-btn g-btn-primary min-w-[8rem]"
                        aria-label={t('gate.daily.delivery.collectFor', { flat: r.unitLabel })}
                        onClick={() => setActing({ row: r, kind: 'collect' })}
                      >
                        ✓ {t('gate.daily.delivery.collect')}
                      </button>
                      <button
                        type="button"
                        className="g-btn min-w-[8rem]"
                        aria-label={t('gate.daily.delivery.returnFor', { flat: r.unitLabel })}
                        onClick={() => setActing({ row: r, kind: 'return' })}
                      >
                        ↩ {t('gate.daily.delivery.return')}
                      </button>
                    </div>
                  )}
                </Row>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
