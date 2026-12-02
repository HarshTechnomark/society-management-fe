'use client';
import { useMemo, useState } from 'react';
import { useServerList } from '@/components/billing/useServerList';
import { Card } from '@/components/common/PageHead';
import { DataTable, type Column } from '@/components/common/DataTable';
import { Segments } from '@/components/residents/common';
import { PlanLocked, FeatureGate } from '@/components/subscription/FeatureGate';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { PERMISSIONS } from '@/constants/permissions';
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { shortDate } from '@/lib/money';
import { parkingWaitlistService as svc } from '@/services/parking.me';
import { drawKeyOf } from '@/services/parking.meMappers';
import type { Draw, VehicleClass, WaitlistItem, WaitlistStatus } from '@/types/parking.me';
import { DrawDialog } from './DrawDialog';
import { type DrawFilter, DrawsList } from './DrawsList';
import { CLASS_LABEL, GROUP_LABEL, PARKING_FEATURE, WAITLIST_CHIP, whenText } from './format';
import {
  AcceptDialog,
  AddFlatDialog,
  CloseEntryDialog,
  OfferDialog,
  RunLotteryDialog,
} from './WaitlistDialogs';

type Scope = 'OPEN' | 'ALL';
const OPEN: WaitlistStatus[] = ['WAITING', 'OFFERED'];
const ALL: WaitlistStatus[] = ['WAITING', 'OFFERED', 'ALLOTTED', 'DECLINED', 'EXPIRED', 'WITHDRAWN'];

type Action =
  | { kind: 'offer' | 'accept' | 'decline' | 'withdraw'; entry: WaitlistItem }
  | { kind: 'add' | 'lottery' }
  | { kind: 'draw'; drawKey: string; initial?: Draw };

/**
 * Admin › Parking › Waitlist (spec 11.1): class switch, queue in BR-19-53 order, paged draws list with status, Add flat, Offer slot (FIFO),
 * Accept / Decline on behalf, Withdraw, Run lottery, View result, Confirm / Reject a draw (second person, step-up).
 * Self-contained: the `(admin)/parking` shell only renders `<WaitlistTab />` (see `index.ts`).
 */
export function WaitlistTab() {
  const canView = usePermission(PERMISSIONS.parking.slots.view);
  if (!canView)
    return (
      <EmptyState
        title="You do not have access"
        text="Ask your chairman or secretary for access to parking."
      />
    );
  return (
    <FeatureGate
      feature={PARKING_FEATURE.waitlist}
      readable
      title="Parking waitlist"
      fallback={<PlanLocked title="Parking waitlist" />}
    >
      <Inner />
    </FeatureGate>
  );
}

/** The draw of a queue row: the rank only while the draw stands (PENDING / CONFIRMED); a rejected draw is named as such. */
const drawLine = (r: WaitlistItem) =>
  r.drawStatus === 'REJECTED' ? `${r.drawRef} (draw rejected)` : `Rank ${r.drawRank} in ${r.drawRef}`;

function Inner() {
  const canEdit = usePermission(PERMISSIONS.parking.slots.edit);
  const canApprove = usePermission(PERMISSIONS.parking.slots.approve);
  // read-only after a downgrade: lists and results stay, writes go
  const inPlan = useFeature(PARKING_FEATURE.waitlist);
  const writes = canEdit && inPlan;
  const [cls, setCls] = useState<VehicleClass>('FOUR_WHEELER');
  const [scope, setScope] = useState<Scope>('OPEN');
  const [action, setAction] = useState<Action | null>(null);
  const load = useLoad(
    () => svc.list({ vehicleClass: cls, status: scope === 'OPEN' ? OPEN : ALL, sortBy: 'queue', limit: 100 }),
    `${cls}:${scope}`,
  );
  const items = useMemo(() => load.data?.items ?? [], [load.data]);
  const waiting = items.filter(i => i.status === 'WAITING').length;
  const [drawFilter, setDrawFilter] = useState<DrawFilter>('ALL');
  const drawList = useServerList(
    page =>
      svc.draws({
        vehicleClass: cls,
        status: drawFilter === 'ALL' ? undefined : [drawFilter],
        page,
        limit: 20,
      }),
    `${cls}:${drawFilter}`,
  );
  // one PENDING draw per class at a time: queued rows of a pending draw, or a pending row of the draws list
  const pendingDraw =
    items.some(i => i.drawStatus === 'PENDING') || drawList.rows.some(d => d.drawStatus === 'PENDING');
  const reloadAll = () => {
    load.reload();
    drawList.reload();
  };
  const done = () => {
    setAction(null);
    reloadAll();
  };

  const columns: Column<WaitlistItem>[] = [
    {
      key: 'pos',
      label: 'Position',
      render: r => r.queuePosition ?? '-',
      sortValue: r => r.queuePosition ?? Number.MAX_SAFE_INTEGER,
    },
    {
      key: 'flat',
      label: 'Flat',
      render: r => <span className="font-semibold">{r.unitLabel}</span>,
      sortValue: r => r.unitLabel,
    },
    { key: 'group', label: 'Group', render: r => GROUP_LABEL[r.priorityGroup] },
    { key: 'joined', label: 'Joined', render: r => shortDate(r.queuedAt), sortValue: r => r.queuedAt },
    {
      key: 'prefs',
      label: 'Preferences',
      render: r =>
        [r.wantsEv ? 'EV charging' : null, r.preferCovered ? 'Covered' : null].filter(Boolean).join(', ') ||
        '-',
    },
    {
      key: 'status',
      label: 'Status',
      render: r => {
        const [label, tone] = WAITLIST_CHIP[r.status];
        return (
          <div className="flex flex-col items-start gap-0.5">
            <Chip tone={tone}>{label}</Chip>
            {r.status === 'OFFERED' && r.offeredSlot && (
              <span className="text-[12.5px] text-muted">
                {r.offeredSlot.slotCode} until {whenText(r.offerExpiresAt)}
              </span>
            )}
            {r.drawRef && (r.drawRank != null || r.drawStatus === 'REJECTED') && (
              <button
                type="button"
                className="text-left text-[12.5px] text-muted underline"
                onClick={() => setAction({ kind: 'draw', drawKey: drawKeyOf(r.drawRef!) })}
              >
                {drawLine(r)}
              </button>
            )}
          </div>
        );
      },
    },
    {
      key: 'actions',
      label: 'Actions',
      hideLabel: true,
      render: r =>
        writes && (r.status === 'WAITING' || r.status === 'OFFERED') ? (
          <div className="flex flex-wrap gap-1.5">
            {r.status === 'WAITING' && (
              <Button size="xs" variant="glass" onClick={() => setAction({ kind: 'offer', entry: r })}>
                Offer slot
              </Button>
            )}
            {r.status === 'OFFERED' && (
              <>
                <Button size="xs" onClick={() => setAction({ kind: 'accept', entry: r })}>
                  Accept
                </Button>
                <Button size="xs" variant="glass" onClick={() => setAction({ kind: 'decline', entry: r })}>
                  Decline
                </Button>
              </>
            )}
            <Button size="xs" variant="ghost" onClick={() => setAction({ kind: 'withdraw', entry: r })}>
              Withdraw
            </Button>
          </div>
        ) : null,
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Segments
          label="Vehicle type"
          value={cls}
          onChange={setCls}
          options={(['FOUR_WHEELER', 'TWO_WHEELER'] as VehicleClass[]).map(c => ({
            key: c,
            label: CLASS_LABEL[c],
          }))}
        />
        {writes && (
          <div className="flex flex-wrap gap-2">
            <Button variant="glass" size="sm" onClick={() => setAction({ kind: 'add' })}>
              Add flat
            </Button>
            <Button
              size="sm"
              onClick={() => setAction({ kind: 'lottery' })}
              disabled={pendingDraw || waiting === 0}
              title={
                pendingDraw
                  ? 'A lottery is waiting for confirmation'
                  : waiting === 0
                    ? 'Nobody is waiting'
                    : undefined
              }
            >
              Run lottery
            </Button>
          </div>
        )}
      </div>

      <Card
        title={`${CLASS_LABEL[cls]} queue`}
        sub="Flats with no slot yet come first, then by the time they joined."
      >
        <Segments
          label="Show"
          value={scope}
          onChange={setScope}
          options={[
            { key: 'OPEN', label: 'Waiting and offered' },
            { key: 'ALL', label: 'All' },
          ]}
        />
        <DataTable
          caption={`${CLASS_LABEL[cls]} waitlist`}
          columns={columns}
          rows={items}
          rowKey={r => r.id}
          loading={load.loading}
          error={load.error}
          onRetry={load.reload}
          searchText={r => r.unitLabel}
          searchLabel="Search flat"
          pageSize={20}
          empty={{
            title: 'Nobody is waiting',
            text: 'Flats join from the resident app, or add one here.',
          }}
        />
      </Card>

      <DrawsList
        vehicleClass={cls}
        filter={drawFilter}
        onFilter={setDrawFilter}
        rows={drawList.rows}
        pagination={drawList.pagination}
        page={drawList.page}
        onPage={drawList.setPage}
        loading={drawList.loading}
        error={drawList.error}
        onRetry={drawList.reload}
        canDecide={canApprove && inPlan}
        onOpen={drawKey => setAction({ kind: 'draw', drawKey })}
      />

      {action?.kind === 'add' && (
        <AddFlatDialog open vehicleClass={cls} onClose={() => setAction(null)} onDone={done} />
      )}
      {action?.kind === 'lottery' && (
        <RunLotteryDialog
          open
          vehicleClass={cls}
          waiting={waiting}
          onClose={() => setAction(null)}
          onDone={draw => {
            reloadAll();
            setAction({ kind: 'draw', drawKey: draw.drawKey, initial: draw });
          }}
        />
      )}
      {action?.kind === 'offer' && (
        <OfferDialog entry={action.entry} onClose={() => setAction(null)} onDone={done} />
      )}
      {action?.kind === 'accept' && (
        <AcceptDialog entry={action.entry} onClose={() => setAction(null)} onDone={done} />
      )}
      {(action?.kind === 'decline' || action?.kind === 'withdraw') && (
        <CloseEntryDialog
          entry={action.entry}
          action={action.kind}
          onClose={() => setAction(null)}
          onDone={done}
        />
      )}
      {action?.kind === 'draw' && (
        <DrawDialog
          drawKey={action.drawKey}
          initial={action.initial}
          canDecide={canApprove && inPlan}
          onClose={() => setAction(null)}
          onChanged={reloadAll}
        />
      )}
    </div>
  );
}
