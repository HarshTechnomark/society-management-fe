'use client';
import { useState, type ReactNode } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { ErrorState } from '@/components/common/ErrorState';
import { KV, Section } from '@/components/residents/common';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { PERMISSIONS } from '@/constants/permissions';
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { todayIST } from '@/lib/indiaDate';
import {
  DOC_TYPES,
  parkingVehiclesService as svc,
  type DeactivateReason,
  type DocType,
  type Vehicle,
  type VehicleWrite,
} from '@/services/parking.vehicles';
import { IssueStickerDialog } from '../stickers/IssueStickerDialog';
import {
  CLASS_LABEL,
  FUEL_LABEL,
  PARKING_FEATURE,
  PLATE_LABEL,
  STICKER_STATUS_LABEL,
  STICKER_STATUS_TONE,
  TAG_LABEL,
  VEHICLE_STATUS_LABEL,
  VEHICLE_STATUS_TONE,
  WARNING_TEXT,
  dayText,
  isPast,
  isPlanError,
  isStale,
  parkingError,
  plainParkingError,
} from './format';

const DOC_LABEL: Record<DocType, string> = { RC: 'RC', INSURANCE: 'Insurance', PUC: 'PUC' };

type Dialog = 'REJECT' | 'BLOCK' | 'DEACTIVATE' | 'STICKER' | null;

/** One document row: "View" fetches a short-lived link (8.12) and shows it inline; a missing file says so. */
function DocumentPreview({
  vehicleId,
  docType,
  present,
}: {
  vehicleId: number;
  docType: DocType;
  present: boolean;
}) {
  const [state, setState] = useState<{ url?: string; error?: string; busy?: boolean } | null>(null);
  const label = DOC_LABEL[docType];
  const view = async () => {
    setState({ busy: true });
    try {
      const r = await svc.documentUrl(vehicleId, docType);
      setState({ url: r.url });
    } catch {
      setState({ error: 'File not available' });
    }
  };
  return (
    <div className="border-b border-[var(--line)] py-2 last:border-0">
      <div className="flex items-center justify-between gap-2 text-[14px]">
        <span className="font-semibold">{label}</span>
        {present ? (
          <Button
            size="xs"
            variant="glass"
            loading={state?.busy}
            onClick={() => void view()}
            aria-label={`View ${label}`}
          >
            View
          </Button>
        ) : (
          <span className="text-muted">Not uploaded</span>
        )}
      </div>
      {state?.error && (
        <p role="alert" className="mt-1 text-[13px] font-medium text-bad">
          {state.error}
        </p>
      )}
      {state?.url && (
        <div className="mt-2">
          <iframe
            title={`${label} preview`}
            src={state.url}
            className="h-64 w-full rounded-xl border border-[var(--line)] bg-white"
          />
          <a
            href={state.url}
            target="_blank"
            rel="noreferrer"
            className="text-[13px] font-semibold text-navy"
          >
            Open in a new tab
          </a>
        </div>
      )}
    </div>
  );
}

/** Deactivate (8.11): reason ADMIN or SOLD, optional note; ISSUED stickers are revoked by the API. */
function DeactivateDialog({
  onCancel,
  onConfirm,
}: {
  onCancel: () => void;
  onConfirm: (reason: DeactivateReason, note: string) => Promise<void>;
}) {
  const [reason, setReason] = useState<DeactivateReason>('ADMIN');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      open
      onClose={onCancel}
      title="Deactivate vehicle"
      description="Its issued stickers are revoked. This cannot be undone; register it again if needed."
      footer={
        <>
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm(reason, note.trim());
              } finally {
                setBusy(false);
              }
            }}
          >
            Deactivate
          </Button>
        </>
      }
    >
      <Select
        label="Reason"
        value={reason}
        onChange={e => setReason(e.target.value as DeactivateReason)}
        options={[
          { value: 'ADMIN', label: 'Removed by the office' },
          { value: 'SOLD', label: 'Sold' },
        ]}
      />
      <Input label="Note (optional)" value={note} maxLength={300} onChange={e => setNote(e.target.value)} />
    </Modal>
  );
}

/** Vehicle detail and verification drawer (spec 11.1 Vehicles): details, RC / insurance / PUC preview, stickers, actions. */
export function VehicleDrawer({
  id,
  onClose,
  onChanged,
}: {
  id: number;
  onClose: () => void;
  onChanged: () => void;
}) {
  const V = PERMISSIONS.parking.vehicles;
  const canEdit = usePermission(V.edit);
  const canDelete = usePermission(V.delete);
  const registryOn = useFeature(PARKING_FEATURE.registry);
  const stickersOn = useFeature(PARKING_FEATURE.stickers);
  const toast = useToast();
  const load = useLoad(
    () =>
      svc.get(id).catch(e => {
        throw plainParkingError(e);
      }),
    id,
  );
  const [dialog, setDialog] = useState<Dialog>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  const run = async (key: string, fn: () => Promise<VehicleWrite | unknown>, done: string) => {
    setBusy(key);
    try {
      const r = await fn();
      const w = (r as Partial<VehicleWrite>)?.warnings ?? [];
      setWarnings(w.map(x => WARNING_TEXT[x]));
      toast.show(done);
      setDialog(null);
      setStale(false);
      load.reload();
      onChanged();
    } catch (e) {
      if (isStale(e)) {
        setDialog(null);
        setStale(true);
      } else toast.show(parkingError(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  const v: Vehicle | null = load.data;
  let body: ReactNode;
  if (load.error != null) {
    body = isPlanError(load.error) ? (
      <PlanLocked title="The vehicle registry" />
    ) : (
      <ErrorState
        error={load.error}
        action={
          <Button size="sm" onClick={load.reload}>
            Try again
          </Button>
        }
        notFoundAction={
          <Button size="sm" variant="glass" onClick={onClose}>
            Close
          </Button>
        }
      />
    );
  } else if (!v || load.loading) {
    body = (
      <div aria-busy="true" aria-label="Loading">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="skeleton mb-2 h-12 w-full" />
        ))}
      </div>
    );
  } else {
    const today = todayIST();
    const write = registryOn && canEdit;
    const open = ['PENDING_VERIFICATION', 'ACTIVE', 'BLOCKED'].includes(v.status);
    body = (
      <>
        {stale && (
          <div className="mb-3">
            <Alert tone="warn">
              Someone else changed this vehicle.{' '}
              <Button size="xs" variant="glass" onClick={() => (setStale(false), load.reload())}>
                Reload
              </Button>
            </Alert>
          </div>
        )}
        {warnings.length > 0 && (
          <div className="mb-3">
            <Alert tone="warn">{warnings.join(' ')}</Alert>
          </div>
        )}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <p className="font-mono text-[22px] font-bold tracking-wider">{v.regNoDisplay}</p>
          <Chip tone={VEHICLE_STATUS_TONE[v.status]}>{VEHICLE_STATUS_LABEL[v.status]}</Chip>
          {v.isOverLimit && <Chip tone="warn">Over limit</Chip>}
          {v.plateFormat === 'OTHER' && <Chip tone="info">{PLATE_LABEL.OTHER}</Chip>}
        </div>
        <Section title="Details">
          <dl>
            <KV label="Flat">{v.unit.label}</KV>
            <KV label="Owner">{v.owner?.name ?? '-'}</KV>
            <KV label="Class">{CLASS_LABEL[v.vehicleClass]}</KV>
            <KV label="Fuel">{FUEL_LABEL[v.fuelType]}</KV>
            <KV label="Make and model">{[v.make, v.model].filter(Boolean).join(' ') || '-'}</KV>
            <KV label="Colour">{v.colour ?? '-'}</KV>
            <KV label="Insurance valid to">
              <span className={isPast(v.insuranceValidTo, today) ? 'text-bad' : undefined}>
                {v.insuranceValidTo ? dayText(v.insuranceValidTo) : '-'}
                {isPast(v.insuranceValidTo, today) ? ' (expired)' : ''}
              </span>
            </KV>
            <KV label="PUC valid to">
              <span className={isPast(v.pucValidTo, today) ? 'text-bad' : undefined}>
                {v.pucValidTo ? dayText(v.pucValidTo) : '-'}
                {isPast(v.pucValidTo, today) ? ' (expired)' : ''}
              </span>
            </KV>
          </dl>
        </Section>
        <Section title="Documents">
          {DOC_TYPES.map(d => (
            <DocumentPreview key={d} vehicleId={v.id} docType={d} present={v.documents[d]} />
          ))}
        </Section>
        <Section
          title="Stickers and tags"
          action={
            write && stickersOn && v.status === 'ACTIVE' ? (
              <Button size="xs" variant="glass" onClick={() => setDialog('STICKER')}>
                Issue sticker
              </Button>
            ) : undefined
          }
        >
          {v.stickers.length === 0 ? (
            <p className="text-[14px] text-muted">No sticker issued.</p>
          ) : (
            <ul className="text-[14px]">
              {v.stickers.map(s => (
                <li key={s.id} className="flex items-center justify-between gap-2 py-1">
                  <span>
                    {s.stickerNo} · {TAG_LABEL[s.tagType]}
                  </span>
                  <Chip tone={STICKER_STATUS_TONE[s.status]}>{STICKER_STATUS_LABEL[s.status]}</Chip>
                </li>
              ))}
            </ul>
          )}
        </Section>
        {!open && <p className="text-[13px] text-muted">This vehicle is closed; no further actions.</p>}
      </>
    );
  }

  const footer =
    v && !load.loading && load.error == null ? (
      <div className="flex flex-wrap justify-end gap-2">
        {registryOn && canEdit && v.status === 'PENDING_VERIFICATION' && (
          <>
            <Button variant="danger-soft" onClick={() => setDialog('REJECT')}>
              Reject
            </Button>
            <Button
              loading={busy === 'approve'}
              onClick={() =>
                void run(
                  'approve',
                  () => svc.verify(v.id, { version: v.version, decision: 'APPROVE' }),
                  `${v.regNoDisplay} verified.`,
                )
              }
            >
              Approve
            </Button>
          </>
        )}
        {registryOn && canEdit && v.status === 'ACTIVE' && (
          <Button variant="danger-soft" onClick={() => setDialog('BLOCK')}>
            Block
          </Button>
        )}
        {registryOn && canEdit && v.status === 'BLOCKED' && (
          <Button
            loading={busy === 'unblock'}
            onClick={() =>
              void run('unblock', () => svc.unblock(v.id, v.version), `${v.regNoDisplay} unblocked.`)
            }
          >
            Unblock
          </Button>
        )}
        {registryOn && canDelete && ['PENDING_VERIFICATION', 'ACTIVE', 'BLOCKED'].includes(v.status) && (
          <Button variant="ghost" onClick={() => setDialog('DEACTIVATE')}>
            Deactivate
          </Button>
        )}
      </div>
    ) : undefined;

  return (
    <>
      <Drawer open onClose={onClose} title="Vehicle" footer={footer}>
        {body}
      </Drawer>
      {v && (
        <>
          <ConfirmReason
            open={dialog === 'REJECT'}
            title={`Reject ${v.regNoDisplay}`}
            description="The flat is told the reason."
            confirmLabel="Reject"
            maxLength={300}
            onCancel={() => setDialog(null)}
            onConfirm={reason =>
              run(
                'reject',
                () => svc.verify(v.id, { version: v.version, decision: 'REJECT', reason }),
                `${v.regNoDisplay} rejected.`,
              )
            }
          />
          <ConfirmReason
            open={dialog === 'BLOCK'}
            title={`Block ${v.regNoDisplay}`}
            description="Guards will refuse entry. The vehicle still counts toward the flat's limit."
            confirmLabel="Block"
            maxLength={300}
            onCancel={() => setDialog(null)}
            onConfirm={reason =>
              run(
                'block',
                () => svc.block(v.id, { version: v.version, reason }),
                `${v.regNoDisplay} blocked.`,
              )
            }
          />
          {dialog === 'DEACTIVATE' && (
            <DeactivateDialog
              onCancel={() => setDialog(null)}
              onConfirm={(reason, note) =>
                run(
                  'deactivate',
                  () => svc.deactivate(v.id, { version: v.version, reason, ...(note ? { note } : {}) }),
                  `${v.regNoDisplay} deactivated.`,
                )
              }
            />
          )}
          {dialog === 'STICKER' && (
            <IssueStickerDialog
              vehicle={{ id: v.id, regNoDisplay: v.regNoDisplay, unitLabel: v.unit.label }}
              onClose={() => setDialog(null)}
              onDone={() => {
                setDialog(null);
                load.reload();
                onChanged();
              }}
            />
          )}
        </>
      )}
    </>
  );
}
