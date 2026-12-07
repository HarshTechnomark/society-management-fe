'use client';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { FileField, FlatPicker, Segments, useUploadsPending } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { workOrdersService } from '@/services/vendors.assets';
import {
  ASSIGNEE_TYPES,
  PRIORITIES,
  WORK_TYPES,
  type AssigneeType,
  type Priority,
  type WorkOrderDetail,
  type WorkOrderInput,
  type WorkOrderSaved,
  type WorkType,
} from '@/types/vendors';
import {
  MEDIA_MAX_BYTES,
  PRIORITY_LABEL,
  WORK_PHOTO_ACCEPT,
  WORK_TYPE_LABEL,
  isStale,
  toMilli,
} from '../format';
import { useVendorsCaps } from '../hooks';
import {
  IdSelect,
  isoToLocal,
  localToIso,
  paiseInput,
  rupeesText,
  useAssetOptions,
  useContractOptions,
  useLocations,
  useStaffOptions,
  useSubmit,
  useVendorOptions,
} from '../assets/partC';

const ASSIGNEE_LABEL = { UNASSIGNED: 'Not assigned', STAFF: 'Society staff', VENDOR: 'Vendor' } as const;
const MAX_COST = 10_000_000_000;

// ---------------------------------------------------------------- new work order (8.7.2)

export interface WorkOrderForm {
  title: string;
  description: string;
  workType: WorkType;
  priority: Priority;
  targetMode: 'asset' | 'location' | 'unit';
  assetId: number | null;
  locationNodeId: number | null;
  unitId: number | null;
  dueAt: string;
  assigneeType: AssigneeType;
  assigneeStaffId: number | null;
  assigneeVendorId: number | null;
  vendorContractId: number | null;
  checklistTemplateId: string;
  photoRequired: boolean;
  fileIds: number[];
}

export const emptyWorkOrderForm = (now = Date.now()): WorkOrderForm => ({
  title: '',
  description: '',
  workType: 'CORRECTIVE',
  priority: 'P3',
  targetMode: 'asset',
  assetId: null,
  locationNodeId: null,
  unitId: null,
  dueAt: isoToLocal(new Date(now + 2 * 86_400_000).toISOString()),
  assigneeType: 'UNASSIGNED',
  assigneeStaffId: null,
  assigneeVendorId: null,
  vendorContractId: null,
  checklistTemplateId: '',
  photoRequired: true,
  fileIds: [],
});

export function workOrderFormErrors(f: WorkOrderForm, now = Date.now()): Record<string, string> {
  const e: Record<string, string> = {};
  const n = f.title.trim().length;
  if (n < 3 || n > 150) e.title = 'Enter 3 to 150 characters.';
  if (f.description.trim().length > 2000) e.description = 'Use at most 2000 characters.';
  if (f.targetMode === 'asset' && f.assetId == null) e.assetId = 'Choose an asset.';
  if (f.targetMode === 'location' && f.locationNodeId == null) e.locationNodeId = 'Choose a location.';
  if (f.targetMode === 'unit' && f.unitId == null) e.unitId = 'Choose a flat.';
  const due = localToIso(f.dueAt);
  if (!due) e.dueAt = 'Enter the due date and time.';
  else {
    const t = new Date(due).getTime();
    if (t <= now || t > now + 365 * 86_400_000) e.dueAt = 'The due time must be in the next 365 days.';
  }
  if (f.assigneeType === 'STAFF' && f.assigneeStaffId == null) e.assigneeStaffId = 'Choose the staff member.';
  if (f.assigneeType === 'VENDOR' && f.assigneeVendorId == null) e.assigneeVendorId = 'Choose the vendor.';
  if (f.checklistTemplateId.trim() && !/^[1-9]\d{0,9}$/.test(f.checklistTemplateId.trim()))
    e.checklistTemplateId = 'Enter the template number.';
  return e;
}

export function workOrderBody(f: WorkOrderForm, checklists: boolean): WorkOrderInput {
  return {
    title: f.title.trim(),
    description: f.description.trim() || null,
    workType: f.workType,
    priority: f.priority,
    assetId: f.targetMode === 'asset' ? f.assetId : null,
    locationNodeId: f.targetMode === 'location' ? f.locationNodeId : null,
    unitId: f.targetMode === 'unit' ? f.unitId : null,
    dueAt: localToIso(f.dueAt)!,
    assigneeType: f.assigneeType,
    assigneeStaffId: f.assigneeType === 'STAFF' ? f.assigneeStaffId : null,
    assigneeVendorId: f.assigneeType === 'VENDOR' ? f.assigneeVendorId : null,
    vendorContractId: f.assigneeType === 'VENDOR' ? f.vendorContractId : null,
    ...(checklists && f.checklistTemplateId.trim()
      ? { checklistTemplateId: Number(f.checklistTemplateId.trim()) }
      : {}),
    photoRequired: f.photoRequired,
    ...(f.fileIds.length ? { fileIds: f.fileIds } : {}),
  };
}

/** Assignee fields shared by the new work order form and the assign dialog. */
function AssigneeFields({
  type,
  staffId,
  vendorId,
  contractId,
  onChange,
  err,
  types = ASSIGNEE_TYPES,
}: {
  type: AssigneeType;
  staffId: number | null;
  vendorId: number | null;
  contractId: number | null;
  onChange: (p: {
    type?: AssigneeType;
    staffId?: number | null;
    vendorId?: number | null;
    contractId?: number | null;
  }) => void;
  err: (k: string) => string | undefined;
  types?: readonly AssigneeType[];
}) {
  const caps = useVendorsCaps();
  const staff = useStaffOptions(type === 'STAFF');
  const vendors = useVendorOptions(type === 'VENDOR');
  const contracts = useContractOptions(
    type === 'VENDOR' && vendorId != null && caps.contracts.read,
    vendorId,
  );
  return (
    <>
      <Select
        label="Assign to"
        value={type}
        onChange={e => onChange({ type: e.target.value as AssigneeType })}
        options={types.map(a => ({ value: a, label: ASSIGNEE_LABEL[a] }))}
      />
      {type === 'STAFF' && (
        <IdSelect
          label="Staff member"
          required
          value={staffId}
          onChange={v => onChange({ staffId: v })}
          options={staff}
          none="Choose staff"
          error={err('assigneeStaffId')}
        />
      )}
      {type === 'VENDOR' && (
        <>
          <IdSelect
            label="Vendor"
            required
            value={vendorId}
            onChange={v => onChange({ vendorId: v, contractId: null })}
            options={vendors}
            none="Choose a vendor"
            error={err('assigneeVendorId')}
          />
          <IdSelect
            label="Contract"
            value={contractId}
            onChange={v => onChange({ contractId: v })}
            options={contracts}
            none="No contract (or the asset's AMC)"
            error={err('vendorContractId')}
          />
        </>
      )}
    </>
  );
}

/** S11 "New work order" (8.7.2, ad hoc only). */
export function NewWorkOrderDialog({
  onClose,
  onDone,
  assetId = null,
}: {
  onClose: () => void;
  onDone: (w: WorkOrderSaved) => void;
  assetId?: number | null;
}) {
  const caps = useVendorsCaps();
  const [f, setF] = useState<WorkOrderForm>(() => ({ ...emptyWorkOrderForm(), assetId }));
  const [local, setLocal] = useState<Record<string, string>>({});
  const s = useSubmit();
  const uploads = useUploadsPending();
  const assets = useAssetOptions(f.targetMode === 'asset');
  const locations = useLocations(f.targetMode === 'location');
  const set = <K extends keyof WorkOrderForm>(k: K, v: WorkOrderForm[K]) => setF(x => ({ ...x, [k]: v }));
  const err = (k: string) => local[k] ?? s.fields[k];
  const submit = async () => {
    const e = workOrderFormErrors(f);
    setLocal(e);
    if (Object.keys(e).length) return;
    await s
      .run(async () => onDone(await workOrdersService.create(workOrderBody(f, caps.workOrders.checklists))))
      .catch(() => undefined);
  };
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title="New work order"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={s.busy} disabled={uploads.uploading} onClick={() => void submit()}>
            Create work order
          </Button>
        </>
      }
    >
      {s.error && (
        <div className="mb-3">
          <Alert tone="bad">{s.error}</Alert>
        </div>
      )}
      <Input
        label="Title"
        required
        maxLength={150}
        value={f.title}
        error={err('title')}
        placeholder="Pump 2 leaking at the seal"
        onChange={e => set('title', e.target.value)}
      />
      <Textarea
        label="Description"
        maxLength={2000}
        value={f.description}
        error={err('description')}
        onChange={e => set('description', e.target.value)}
      />
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Select
          label="Work type"
          value={f.workType}
          onChange={e => {
            const w = e.target.value as WorkType;
            setF(x => ({ ...x, workType: w, priority: w === 'BREAKDOWN' ? 'P1' : x.priority }));
          }}
          options={WORK_TYPES.map(w => ({ value: w, label: WORK_TYPE_LABEL[w] }))}
        />
        <Select
          label="Priority"
          value={f.priority}
          onChange={e => set('priority', e.target.value as Priority)}
          options={PRIORITIES.map(p => ({ value: p, label: PRIORITY_LABEL[p] }))}
        />
      </div>
      {f.workType === 'BREAKDOWN' && caps.assets.breakdown && (
        <Alert tone="info">The asset is marked as broken down until this work is signed off.</Alert>
      )}
      <Segments
        label="Work on"
        options={[
          { key: 'asset', label: 'An asset' },
          { key: 'location', label: 'A location' },
          { key: 'unit', label: 'A flat' },
        ]}
        value={f.targetMode}
        onChange={k => set('targetMode', k)}
      />
      {f.targetMode === 'asset' && (
        <IdSelect
          label="Asset"
          required
          value={f.assetId}
          onChange={v => set('assetId', v)}
          options={assets}
          none="Choose an asset"
          error={err('assetId')}
        />
      )}
      {f.targetMode === 'location' && (
        <IdSelect
          label="Location"
          required
          value={f.locationNodeId}
          onChange={v => set('locationNodeId', v)}
          options={locations}
          none="Choose a location"
          error={err('locationNodeId')}
        />
      )}
      {f.targetMode === 'unit' && (
        <FlatPicker value={f.unitId} onChange={id => set('unitId', id)} error={err('unitId')} />
      )}
      <Input
        label="Due by"
        type="datetime-local"
        required
        value={f.dueAt}
        error={err('dueAt')}
        onChange={e => set('dueAt', e.target.value)}
      />
      <AssigneeFields
        type={f.assigneeType}
        staffId={f.assigneeStaffId}
        vendorId={f.assigneeVendorId}
        contractId={f.vendorContractId}
        err={err}
        onChange={p =>
          setF(x => ({
            ...x,
            ...(p.type !== undefined ? { assigneeType: p.type } : {}),
            ...(p.staffId !== undefined ? { assigneeStaffId: p.staffId } : {}),
            ...(p.vendorId !== undefined ? { assigneeVendorId: p.vendorId } : {}),
            ...(p.contractId !== undefined ? { vendorContractId: p.contractId } : {}),
          }))
        }
      />
      {caps.workOrders.checklists && (
        <Input
          label="Checklist template number"
          inputMode="numeric"
          value={f.checklistTemplateId}
          error={err('checklistTemplateId')}
          onChange={e => set('checklistTemplateId', e.target.value)}
        />
      )}
      <Checkbox
        label="Photo proof needed at completion"
        checked={f.photoRequired}
        onChange={e => set('photoRequired', e.target.checked)}
      />
      <FileField
        label="Before photo"
        purpose="WORK_PHOTO"
        accept={WORK_PHOTO_ACCEPT}
        maxBytes={MEDIA_MAX_BYTES}
        camera
        onBusyChange={uploads.track}
        onChange={id => set('fileIds', id ? [id] : [])}
      />
    </Modal>
  );
}

// ---------------------------------------------------------------- assign (8.7.4)

export function AssignDialog({
  wo,
  onClose,
  onDone,
  onStale,
}: {
  wo: WorkOrderDetail;
  onClose: () => void;
  onDone: () => void;
  onStale: () => void;
}) {
  const [type, setType] = useState<AssigneeType>(
    wo.assigneeType === 'UNASSIGNED' ? 'STAFF' : wo.assigneeType,
  );
  const [staffId, setStaff] = useState<number | null>(wo.assigneeStaffId);
  const [vendorId, setVendor] = useState<number | null>(wo.assigneeVendorId);
  const [contractId, setContract] = useState<number | null>(wo.vendorContractId);
  const [note, setNote] = useState('');
  const [local, setLocal] = useState<Record<string, string>>({});
  const s = useSubmit();
  // UNASSIGNED only from ASSIGNED; a ticket work order keeps its vendor (module 15 reassigns).
  const types = ASSIGNEE_TYPES.filter(t => t !== 'UNASSIGNED' || wo.status === 'ASSIGNED');
  const err = (k: string) => local[k] ?? s.fields[k];
  const submit = async () => {
    const e: Record<string, string> = {};
    if (type === 'STAFF' && staffId == null) e.assigneeStaffId = 'Choose the staff member.';
    if (type === 'VENDOR' && vendorId == null) e.assigneeVendorId = 'Choose the vendor.';
    if (note.trim().length > 300) e.note = 'Use at most 300 characters.';
    setLocal(e);
    if (Object.keys(e).length) return;
    await s
      .run(async () => {
        await workOrdersService.assign(wo.id, {
          assigneeType: type,
          ...(type === 'STAFF' ? { assigneeStaffId: staffId } : {}),
          ...(type === 'VENDOR' ? { assigneeVendorId: vendorId, vendorContractId: contractId } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
          version: wo.version,
        });
        onDone();
      })
      .catch(x => isStale(x) && onStale());
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={wo.assignee ? 'Reassign work order' : 'Assign work order'}
      description={
        wo.ticketId ? 'This work order came from a ticket; change the vendor from the ticket.' : undefined
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={s.busy} onClick={() => void submit()}>
            {type === 'UNASSIGNED' ? 'Unassign' : 'Assign'}
          </Button>
        </>
      }
    >
      {s.error && (
        <div className="mb-3">
          <Alert tone="bad">{s.error}</Alert>
        </div>
      )}
      <AssigneeFields
        type={type}
        staffId={staffId}
        vendorId={vendorId}
        contractId={contractId}
        types={types}
        err={err}
        onChange={p => {
          if (p.type !== undefined) setType(p.type);
          if (p.staffId !== undefined) setStaff(p.staffId);
          if (p.vendorId !== undefined) setVendor(p.vendorId);
          if (p.contractId !== undefined) setContract(p.contractId);
        }}
      />
      <Input
        label="Note"
        maxLength={300}
        value={note}
        error={err('note')}
        onChange={e => setNote(e.target.value)}
      />
    </Modal>
  );
}

// ---------------------------------------------------------------- complete (8.7.5, BR-21-59)

export function CompleteDialog({
  wo,
  onClose,
  onDone,
  onStale,
}: {
  wo: WorkOrderDetail;
  onClose: () => void;
  onDone: () => void;
  onStale: () => void;
}) {
  const [note, setNote] = useState('');
  const [labour, setLabour] = useState(paiseInput(wo.labourCostPaise || null));
  const [material, setMaterial] = useState(paiseInput(wo.materialCostPaise || null));
  const [other, setOther] = useState(paiseInput(wo.otherCostPaise || null));
  const [reading, setReading] = useState('');
  const [fileIds, setFileIds] = useState<number[]>([]);
  const [local, setLocal] = useState<Record<string, string>>({});
  const s = useSubmit();
  const uploads = useUploadsPending();
  const err = (k: string) => local[k] ?? s.fields[k];
  const needsPhoto = wo.photoRequired && wo.photos.length === 0;
  const checklistPending = wo.checklist.templateId != null && wo.checklist.result == null;

  const submit = async () => {
    const e: Record<string, string> = {};
    const costs = { labourCostPaise: labour, materialCostPaise: material, otherCostPaise: other };
    const paise: Record<string, number> = {};
    for (const [k, v] of Object.entries(costs)) {
      const p = rupeesText(v);
      if (p != null && (Number.isNaN(p) || p > MAX_COST)) e[k] = 'Enter an amount in rupees.';
      else if (p != null) paise[k] = p;
    }
    if (note.trim().length > 1000) e.completionNote = 'Use at most 1000 characters.';
    const milli = reading.trim() ? toMilli(reading) : null;
    if ((reading.trim() || wo.meterReadingRequired) && milli == null)
      e.meterReadingMilli = 'Enter the meter reading.';
    if (needsPhoto && fileIds.length === 0) e.fileIds = 'Add a photo or file as proof.';
    setLocal(e);
    if (Object.keys(e).length) return;
    await s
      .run(async () => {
        await workOrdersService.act(wo.id, {
          action: 'COMPLETE',
          ...(note.trim() ? { completionNote: note.trim() } : {}),
          ...paise,
          ...(milli != null ? { meterReadingMilli: milli } : {}),
          ...(fileIds.length ? { fileIds } : {}),
          version: wo.version,
        });
        onDone();
      })
      .catch(x => isStale(x) && onStale());
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Complete ${wo.workOrderNo}`}
      description="Recorded on behalf of the assignee."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={s.busy} disabled={uploads.uploading} onClick={() => void submit()}>
            Mark complete
          </Button>
        </>
      }
    >
      {s.error && (
        <div className="mb-3">
          <Alert tone="bad">{s.error}</Alert>
        </div>
      )}
      {checklistPending && (
        <div className="mb-3">
          <Alert tone="warn">The checklist is not finished yet. It must be done in the work app first.</Alert>
        </div>
      )}
      <Textarea
        label="What was done"
        maxLength={1000}
        value={note}
        error={err('completionNote')}
        onChange={e => setNote(e.target.value)}
      />
      <div className="grid gap-x-3 sm:grid-cols-3">
        <Input
          label="Labour (₹)"
          inputMode="decimal"
          value={labour}
          error={err('labourCostPaise')}
          onChange={e => setLabour(e.target.value)}
        />
        <Input
          label="Material (₹)"
          inputMode="decimal"
          value={material}
          error={err('materialCostPaise')}
          onChange={e => setMaterial(e.target.value)}
        />
        <Input
          label="Other (₹)"
          inputMode="decimal"
          value={other}
          error={err('otherCostPaise')}
          onChange={e => setOther(e.target.value)}
        />
      </div>
      {(wo.meterReadingRequired || wo.scheduleId != null) && (
        <Input
          label={
            wo.meterReadingRequired ? 'Meter reading at completion (needed)' : 'Meter reading at completion'
          }
          inputMode="decimal"
          value={reading}
          error={err('meterReadingMilli')}
          hint="Needed for plans driven by run hours."
          onChange={e => setReading(e.target.value)}
        />
      )}
      <FileField
        label={needsPhoto ? 'Completion photo (needed)' : 'Completion photo'}
        purpose="WORK_PHOTO"
        accept={WORK_PHOTO_ACCEPT}
        maxBytes={MEDIA_MAX_BYTES}
        camera
        onBusyChange={uploads.track}
        onChange={id => setFileIds(id ? [id] : [])}
      />
      {err('fileIds') && (
        <p role="alert" className="-mt-3 mb-3 text-[12.5px] font-medium text-bad">
          {err('fileIds')}
        </p>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------- verify / reopen (8.7.6)

export function VerifyDialog({
  wo,
  decision,
  canRate,
  onClose,
  onDone,
  onStale,
}: {
  wo: WorkOrderDetail;
  decision: 'APPROVE' | 'REOPEN';
  canRate: boolean;
  onClose: () => void;
  onDone: () => void;
  onStale: () => void;
}) {
  const [note, setNote] = useState('');
  const [rating, setRating] = useState<number | null>(null);
  const [local, setLocal] = useState<string | null>(null);
  const s = useSubmit();
  const rate = canRate && decision === 'APPROVE' && wo.assigneeType === 'VENDOR';
  const submit = async () => {
    const n = note.trim();
    if (decision === 'REOPEN' && (n.length < 10 || n.length > 500))
      return setLocal('Enter 10 to 500 characters.');
    if (n.length > 500) return setLocal('Use at most 500 characters.');
    setLocal(null);
    await s
      .run(async () => {
        await workOrdersService.verify(wo.id, {
          decision,
          ...(n ? { signOffNote: n } : {}),
          ...(rate && rating ? { rating } : {}),
          version: wo.version,
        });
        onDone();
      })
      .catch(x => isStale(x) && onStale());
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={decision === 'APPROVE' ? `Sign off ${wo.workOrderNo}` : `Reopen ${wo.workOrderNo}`}
      description={
        decision === 'APPROVE'
          ? 'Confirms the work is done. Costs are added to the asset.'
          : `Sends it back to the assignee. Reopened ${wo.reopenCount} of 5 times so far.`
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={decision === 'APPROVE' ? 'primary' : 'danger'}
            loading={s.busy}
            onClick={() => void submit()}
          >
            {decision === 'APPROVE' ? 'Sign off' : 'Reopen'}
          </Button>
        </>
      }
    >
      {s.error && (
        <div className="mb-3">
          <Alert tone="bad">{s.error}</Alert>
        </div>
      )}
      {rate && (
        <fieldset className="mb-4">
          <legend className="mb-1.5 text-[13px] font-semibold">Rate the vendor</legend>
          <div role="radiogroup" aria-label="Rating" className="flex gap-1">
            {[1, 2, 3, 4, 5].map(n => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={rating === n}
                aria-label={`${n} star${n === 1 ? '' : 's'}`}
                onClick={() => setRating(rating === n ? null : n)}
                className={`text-[26px] leading-none ${rating != null && n <= rating ? 'text-[#c9a961]' : 'text-black/20'}`}
              >
                ★
              </button>
            ))}
          </div>
        </fieldset>
      )}
      <Textarea
        label={decision === 'REOPEN' ? 'What still needs doing' : 'Sign-off note'}
        required={decision === 'REOPEN'}
        maxLength={500}
        value={note}
        error={local ?? s.fields.signOffNote}
        onChange={e => setNote(e.target.value)}
      />
    </Modal>
  );
}

// ---------------------------------------------------------------- hold, cancel, costs

export function HoldDialog({
  wo,
  onClose,
  onDone,
  onError,
}: {
  wo: WorkOrderDetail;
  onClose: () => void;
  onDone: () => void;
  onError: (e: unknown) => void;
}) {
  return (
    <ConfirmReason
      open
      title={`Put ${wo.workOrderNo} on hold?`}
      description="For example waiting for a spare part."
      confirmLabel="Put on hold"
      variant="primary"
      minLength={5}
      maxLength={300}
      onCancel={onClose}
      onConfirm={async holdReason => {
        try {
          await workOrdersService.act(wo.id, { action: 'HOLD', holdReason, version: wo.version });
          onDone();
        } catch (e) {
          onError(e);
        }
      }}
    />
  );
}

export function CancelDialog({
  wo,
  onClose,
  onDone,
  onError,
}: {
  wo: WorkOrderDetail;
  onClose: () => void;
  onDone: () => void;
  onError: (e: unknown) => void;
}) {
  return (
    <ConfirmReason
      open
      title={`Cancel ${wo.workOrderNo}?`}
      description={wo.asset?.status === 'BREAKDOWN' ? 'The asset stays marked as broken down.' : undefined}
      confirmLabel="Cancel work order"
      minLength={10}
      maxLength={500}
      onCancel={onClose}
      onConfirm={async reason => {
        try {
          await workOrdersService.cancel(wo.id, { reason, version: wo.version });
          onDone();
        } catch (e) {
          onError(e);
        }
      }}
    />
  );
}

/** 8.7.3 costs (labour, material, other) before sign-off. */
export function CostsDialog({
  wo,
  onClose,
  onDone,
  onStale,
}: {
  wo: WorkOrderDetail;
  onClose: () => void;
  onDone: () => void;
  onStale: () => void;
}) {
  const [v, setV] = useState({
    labourCostPaise: paiseInput(wo.labourCostPaise),
    materialCostPaise: paiseInput(wo.materialCostPaise),
    otherCostPaise: paiseInput(wo.otherCostPaise),
  });
  const [local, setLocal] = useState<Record<string, string>>({});
  const s = useSubmit();
  const submit = async () => {
    const e: Record<string, string> = {};
    const body: Record<string, number> = {};
    for (const [k, t] of Object.entries(v)) {
      const p = rupeesText(t) ?? 0;
      if (Number.isNaN(p) || p > MAX_COST) e[k] = 'Enter an amount in rupees.';
      else body[k] = p;
    }
    setLocal(e);
    if (Object.keys(e).length) return;
    await s
      .run(async () => {
        await workOrdersService.update(wo.id, { ...body, version: wo.version });
        onDone();
      })
      .catch(x => isStale(x) && onStale());
  };
  const field = (k: keyof typeof v, label: string) => (
    <Input
      label={label}
      inputMode="decimal"
      value={v[k]}
      error={local[k] ?? s.fields[k]}
      onChange={e => setV(x => ({ ...x, [k]: e.target.value }))}
    />
  );
  return (
    <Modal
      open
      onClose={onClose}
      title="Work order costs"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={s.busy} onClick={() => void submit()}>
            Save costs
          </Button>
        </>
      }
    >
      {s.error && (
        <div className="mb-3">
          <Alert tone="bad">{s.error}</Alert>
        </div>
      )}
      {field('labourCostPaise', 'Labour (₹)')}
      {field('materialCostPaise', 'Material (₹)')}
      {field('otherCostPaise', 'Other (₹)')}
    </Modal>
  );
}
