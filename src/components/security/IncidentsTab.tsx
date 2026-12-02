'use client';
import { useRef, useState } from 'react';
import { ErrorState } from '@/components/common/ErrorState';
import { FormDialog, KV, Section, Segments } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { fileUploadAvailable, uploadFile } from '@/lib/fileUpload';
import { securityService } from '@/services/security.service';
import type { Incident, IncidentCategory, IncidentPatch, IncidentStatus, Severity } from '@/types/security';
import { LoadState, Pager, Table, td, tr } from '@/components/visitors/common';
import {
  fieldErrorsOf,
  gateError,
  isoToLocal,
  localToIso,
  plainError,
  shortDateTime,
} from '@/components/visitors/format';
import {
  CATEGORY_LABEL,
  INCIDENT_LABEL,
  INCIDENT_TONE,
  NEXT_STATUS,
  SEVERITY_LABEL,
  SEVERITY_TONE,
  SOURCE_LABEL,
} from './format';
import { PlaceSelect, useAssignees, usePlaces } from './pickers';

const MAX_EVIDENCE = 5;

/** Up to 5 evidence photos, each uploaded as `SECURITY_EVIDENCE` when chosen. */
export function EvidencePicker({
  value,
  onChange,
  max = MAX_EVIDENCE,
}: {
  value: { fileId: number; name: string }[];
  onChange: (v: { fileId: number; name: string }[]) => void;
  max?: number;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const available = fileUploadAvailable();
  const pick = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    setProblem(null);
    const next = [...value];
    try {
      for (const f of Array.from(list)) {
        if (next.length >= max) {
          setProblem(`You can add up to ${max} photos.`);
          break;
        }
        const up = await uploadFile(f, 'SECURITY_EVIDENCE');
        next.push({ fileId: up.fileId, name: f.name });
      }
    } catch (e) {
      setProblem(gateError(e));
    } finally {
      onChange(next);
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };
  return (
    <div className="mb-4">
      <span className="text-[13px] font-semibold">Evidence photos</span>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        {value.map(f => (
          <Chip key={f.fileId} tone="info">
            {f.name}
            <button
              type="button"
              aria-label={`Remove ${f.name}`}
              className="ml-1.5 font-bold"
              onClick={() => onChange(value.filter(x => x.fileId !== f.fileId))}
            >
              x
            </button>
          </Chip>
        ))}
        {value.length < max && (
          <label className="cursor-pointer rounded-full bg-white/60 px-3.5 py-1.5 text-[13px] font-semibold">
            {busy ? 'Uploading' : 'Add photo'}
            <input
              ref={input}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="sr-only"
              aria-label="Evidence photos"
              disabled={busy || !available}
              onChange={e => void pick(e.target.files)}
            />
          </label>
        )}
      </div>
      {!available && <p className="mt-1 text-[12.5px] text-muted">File upload is not available yet.</p>}
      {problem && (
        <p role="alert" className="mt-1 text-[12.5px] text-bad">
          {problem}
        </p>
      )}
    </div>
  );
}

export interface IncidentForm {
  title: string;
  category: IncidentCategory | '';
  severity: Severity;
  description: string;
  occurredAt: string;
  place: string;
  locationText: string;
}

/** Spec 8.9 field rules. */
export function incidentErrors(f: IncidentForm, now = Date.now()): Record<string, string> {
  const e: Record<string, string> = {};
  if (f.title.trim().length < 5 || f.title.trim().length > 150) e.title = 'Title: 5 to 150 characters.';
  if (!f.category) e.category = 'Choose a category.';
  if (f.description.trim().length < 10 || f.description.trim().length > 4000)
    e.description = 'Describe what happened (at least 10 characters).';
  if (!f.occurredAt) e.occurredAt = 'Choose when it happened.';
  else {
    const t = Date.parse(localToIso(f.occurredAt));
    if (t > now + 5 * 60000) e.occurredAt = 'This cannot be in the future.';
    else if (t < now - 30 * 86400000) e.occurredAt = 'Only the last 30 days.';
  }
  if (!f.place && !f.locationText.trim()) e.locationNodeId = 'Choose a place or type where it happened.';
  return e;
}

function NewIncidentDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { spots } = usePlaces();
  const [f, setF] = useState<IncidentForm>(() => ({
    title: '',
    category: '',
    severity: 'MEDIUM',
    description: '',
    occurredAt: isoToLocal(new Date().toISOString()),
    place: '',
    locationText: '',
  }));
  const [files, setFiles] = useState<{ fileId: number; name: string }[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (p: Partial<IncidentForm>) => setF(prev => ({ ...prev, ...p }));
  return (
    <FormDialog
      title="Report incident"
      submitLabel="Report"
      wide
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const e = incidentErrors(f);
        setErrors(e);
        if (Object.keys(e).length) return { error: 'Check the highlighted fields.' };
        try {
          await securityService.createIncident({
            title: f.title.trim(),
            category: f.category as IncidentCategory,
            severity: f.severity,
            description: f.description.trim(),
            occurredAt: localToIso(f.occurredAt),
            ...(f.place ? { locationNodeId: Number(f.place) } : {}),
            ...(f.locationText.trim() ? { locationText: f.locationText.trim() } : {}),
            ...(files.length ? { fileIds: files.map(x => x.fileId) } : {}),
          });
          return { message: 'Incident reported' };
        } catch (err) {
          setErrors(fieldErrorsOf(err));
          return { error: gateError(err) };
        }
      }}
    >
      <Input
        label="Title"
        value={f.title}
        onChange={e => set({ title: e.target.value })}
        error={errors.title}
        required
      />
      <div className="grid gap-x-3 sm:grid-cols-3">
        <Select
          label="Category"
          value={f.category}
          onChange={e => set({ category: e.target.value as IncidentCategory })}
          error={errors.category}
          options={[
            { value: '', label: 'Choose' },
            ...(Object.keys(CATEGORY_LABEL) as IncidentCategory[]).map(c => ({
              value: c,
              label: CATEGORY_LABEL[c],
            })),
          ]}
        />
        <Select
          label="Severity"
          value={f.severity}
          onChange={e => set({ severity: e.target.value as Severity })}
          options={(Object.keys(SEVERITY_LABEL) as Severity[]).map(s => ({
            value: s,
            label: SEVERITY_LABEL[s],
          }))}
        />
        <Input
          label="When"
          type="datetime-local"
          value={f.occurredAt}
          onChange={e => set({ occurredAt: e.target.value })}
          error={errors.occurredAt}
        />
      </div>
      <Textarea
        label="What happened"
        value={f.description}
        onChange={e => set({ description: e.target.value })}
        error={errors.description}
        rows={4}
      />
      <div className="grid gap-x-3 sm:grid-cols-2">
        <PlaceSelect
          spots={spots}
          value={f.place}
          onChange={v => set({ place: v })}
          error={errors.locationNodeId}
          emptyLabel="Not in the list"
        />
        <Input
          label="Or describe the place"
          value={f.locationText}
          onChange={e => set({ locationText: e.target.value })}
          maxLength={150}
        />
      </div>
      <EvidencePicker value={files} onChange={setFiles} />
    </FormDialog>
  );
}

/** The PATCH body of a status change; the notes 6.8 needs are checked first. */
export function statusPatch(
  incident: Incident,
  next: IncidentStatus,
  note: string,
): { body?: IncidentPatch; error?: string } {
  const n = note.trim();
  if (next === 'ACTION_TAKEN' && (n.length < 5 || n.length > 2000))
    return { error: 'Write what was done (5 to 2000 characters).' };
  if (next === 'CLOSED' && (n.length < 5 || n.length > 1000))
    return { error: 'Write a closing note (5 to 1000 characters).' };
  return {
    body: {
      status: next,
      ...(next === 'ACTION_TAKEN' ? { actionNote: n } : {}),
      ...(next === 'CLOSED' ? { closureNote: n } : {}),
      version: incident.version,
    },
  };
}

function ManageIncident({ incident, onSaved }: { incident: Incident; onSaved: () => void }) {
  const toast = useToast();
  const assignees = useAssignees(true);
  const [next, setNext] = useState<IncidentStatus | ''>('');
  const [note, setNote] = useState('');
  const [assignee, setAssignee] = useState(
    incident.assignedToUserId ? String(incident.assignedToUserId) : '',
  );
  const [severity, setSeverity] = useState<Severity>(incident.severity);
  const [ticket, setTicket] = useState(incident.helpdeskTicketId ? String(incident.helpdeskTicketId) : '');
  const [files, setFiles] = useState<{ fileId: number; name: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (body: IncidentPatch, done: string) => {
    setBusy(true);
    setError(null);
    try {
      await securityService.updateIncident(incident.id, body);
      toast.show(done);
      setNext('');
      setNote('');
      setFiles([]);
      onSaved();
    } catch (e) {
      setError(gateError(e));
    } finally {
      setBusy(false);
    }
  };
  const changeStatus = () => {
    if (!next) return;
    const r = statusPatch(incident, next, note);
    if (r.error) setError(r.error);
    else if (r.body) void run(r.body, `Marked ${INCIDENT_LABEL[next].toLowerCase()}`);
  };
  const saveDetails = () => {
    const body: IncidentPatch = { version: incident.version };
    if (severity !== incident.severity) body.severity = severity;
    const assignTo = assignee ? Number(assignee) : null;
    if (assignTo !== incident.assignedToUserId) body.assignedToUserId = assignTo;
    const ticketId = ticket ? Number(ticket) : null;
    if (ticketId !== incident.helpdeskTicketId) body.helpdeskTicketId = ticketId;
    if (files.length) body.fileIds = files.map(f => f.fileId);
    if (Object.keys(body).length === 1) return setError('Nothing changed.');
    void run(body, 'Incident saved');
  };
  const options = NEXT_STATUS[incident.status];
  return (
    <Section title="Manage">
      {error && (
        <Alert tone="bad" className="mb-3">
          {error}
        </Alert>
      )}
      <div className="mb-4 rounded-2xl bg-white/50 p-3">
        <Select
          label="Change status"
          value={next}
          onChange={e => setNext(e.target.value as IncidentStatus)}
          options={[
            { value: '', label: 'Choose' },
            ...options.map(s => ({
              value: s,
              label: s === 'UNDER_REVIEW' && incident.status === 'CLOSED' ? 'Reopen' : INCIDENT_LABEL[s],
            })),
          ]}
        />
        {(next === 'ACTION_TAKEN' || next === 'CLOSED') && (
          <Textarea
            label={next === 'CLOSED' ? 'Closing note' : 'What was done'}
            value={note}
            onChange={e => setNote(e.target.value)}
            rows={3}
          />
        )}
        <Button size="sm" disabled={!next} loading={busy} onClick={changeStatus}>
          Update status
        </Button>
      </div>
      <div className="rounded-2xl bg-white/50 p-3">
        <div className="grid gap-x-3 sm:grid-cols-2">
          <Select
            label="Assigned to"
            value={assignee}
            onChange={e => setAssignee(e.target.value)}
            options={[
              { value: '', label: 'Nobody' },
              ...(incident.assignedToUserId && !assignees.some(a => a.userId === incident.assignedToUserId)
                ? [
                    {
                      value: String(incident.assignedToUserId),
                      label: incident.assignedToName ?? 'Current assignee',
                    },
                  ]
                : []),
              ...assignees.map(a => ({ value: String(a.userId), label: a.name })),
            ]}
          />
          <Select
            label="Severity"
            value={severity}
            onChange={e => setSeverity(e.target.value as Severity)}
            options={(Object.keys(SEVERITY_LABEL) as Severity[]).map(s => ({
              value: s,
              label: SEVERITY_LABEL[s],
            }))}
          />
          <Input
            label="Helpdesk ticket id (optional)"
            inputMode="numeric"
            value={ticket}
            onChange={e => setTicket(e.target.value.replace(/\D/g, ''))}
          />
        </div>
        {incident.files.length < MAX_EVIDENCE && (
          <EvidencePicker value={files} onChange={setFiles} max={MAX_EVIDENCE - incident.files.length} />
        )}
        <Button size="sm" variant="glass" loading={busy} onClick={saveDetails}>
          Save
        </Button>
      </div>
    </Section>
  );
}

function IncidentDrawer({
  id,
  canEdit,
  onClose,
  onChanged,
}: {
  id: number;
  canEdit: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const load = useLoad(() => securityService.incident(id), id);
  const i = load.data;
  return (
    <Drawer open onClose={onClose} title={i?.title ?? 'Incident'} size={640}>
      {load.error != null ? (
        <ErrorState error={plainError(load.error)} />
      ) : !i ? (
        <div className="skeleton h-40 w-full" aria-busy="true" aria-label="Loading" />
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            <Chip tone={INCIDENT_TONE[i.status]}>{INCIDENT_LABEL[i.status]}</Chip>
            <Chip tone={SEVERITY_TONE[i.severity]}>{SEVERITY_LABEL[i.severity]}</Chip>
            <Chip>{CATEGORY_LABEL[i.category]}</Chip>
          </div>
          <p className="mb-4 whitespace-pre-wrap text-[14px]">{i.description}</p>
          <dl className="mb-4">
            <KV label="When">{shortDateTime(i.occurredAt)}</KV>
            <KV label="Where">{i.locationName ?? i.locationText ?? '-'}</KV>
            <KV label="Flats">{i.involvedUnitLabels.join(', ') || '-'}</KV>
            <KV label="Reported by">
              {[i.reportedByName, SOURCE_LABEL[i.source]].filter(Boolean).join(' · ')}
            </KV>
            <KV label="Assigned to">{i.assignedToName ?? 'Nobody'}</KV>
            {i.helpdeskTicketId && <KV label="Helpdesk ticket">#{i.helpdeskTicketId}</KV>}
            {i.actionNote && <KV label="Action taken">{i.actionNote}</KV>}
            {i.closureNote && <KV label="Closing note">{i.closureNote}</KV>}
          </dl>
          {i.files.length > 0 && (
            <Section title="Evidence">
              <div className="flex flex-wrap gap-2">
                {i.files.map(f =>
                  f.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={f.fileId}
                      src={f.url}
                      alt={f.name ?? 'Evidence photo'}
                      className="h-24 w-24 rounded-xl object-cover"
                    />
                  ) : (
                    <Chip key={f.fileId}>{f.name ?? `Photo ${f.fileId}`}</Chip>
                  ),
                )}
              </div>
            </Section>
          )}
          <Section title="Timeline">
            {i.timeline.length === 0 ? (
              <p className="text-[13px] text-muted">No updates yet.</p>
            ) : (
              <ol aria-label="Incident timeline" className="flex flex-col gap-2">
                {i.timeline.map((t, k) => (
                  <li key={k} className="text-[14px]">
                    <span className="font-semibold">{t.label}</span>
                    <span className="block text-[12.5px] text-muted">
                      {[shortDateTime(t.at), t.byName, t.note].filter(Boolean).join(' · ')}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Section>
          {canEdit && (
            <ManageIncident
              incident={i}
              onSaved={() => {
                load.reload();
                onChanged();
              }}
            />
          )}
        </>
      )}
    </Drawer>
  );
}

type StatusKey = IncidentStatus | 'ALL';

/** Incidents tab (spec 11.3): list with severity chips, drawer with timeline, assign, status change, photos. */
export function IncidentsTab({ canEdit }: { canEdit: boolean }) {
  const [status, setStatus] = useState<StatusKey>('ALL');
  const [severity, setSeverity] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const query = {
    status: status === 'ALL' ? undefined : status,
    severity: (severity || undefined) as Severity | undefined,
    q: q.trim() || undefined,
    sortBy: 'occurredAt' as const,
    sortOrder: 'desc' as const,
    page,
    limit: 20,
  };
  const load = useLoad(() => securityService.incidents(query), JSON.stringify(query));
  const reset = (fn: () => void) => {
    fn();
    setPage(1);
  };
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <Segments
          label="Incident status"
          options={[
            { key: 'ALL' as const, label: 'All' },
            ...(Object.keys(INCIDENT_LABEL) as IncidentStatus[]).map(s => ({
              key: s,
              label: INCIDENT_LABEL[s],
            })),
          ]}
          value={status}
          onChange={k => reset(() => setStatus(k))}
        />
        {canEdit && <Button onClick={() => setCreating(true)}>Report incident</Button>}
      </div>
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Input label="Search" type="search" value={q} onChange={e => reset(() => setQ(e.target.value))} />
        <Select
          label="Severity"
          value={severity}
          onChange={e => reset(() => setSeverity(e.target.value))}
          options={[
            { value: '', label: 'Any severity' },
            ...(Object.keys(SEVERITY_LABEL) as Severity[]).map(s => ({ value: s, label: SEVERITY_LABEL[s] })),
          ]}
        />
      </div>
      <LoadState
        load={load}
        feature="Incident reports"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: 'No incidents',
          text: 'Incidents reported by guards, from SOS alerts and patrol rounds show here.',
          action: canEdit ? <Button onClick={() => setCreating(true)}>Report incident</Button> : undefined,
        }}
      >
        {data => (
          <>
            <Table caption="Incidents" head={['Incident', 'When', 'Severity', 'Status', 'Assigned to']}>
              {data.items.map(i => (
                <tr
                  key={i.id}
                  className={`${tr} cursor-pointer hover:bg-white/40`}
                  onClick={() => setOpenId(i.id)}
                >
                  <td className={td}>
                    <button
                      type="button"
                      className="block text-left font-semibold underline-offset-2 hover:underline"
                      onClick={e => {
                        e.stopPropagation();
                        setOpenId(i.id);
                      }}
                    >
                      {i.title}
                    </button>
                    <span className="block text-[12.5px] text-muted">
                      {[CATEGORY_LABEL[i.category], i.locationName ?? i.locationText, SOURCE_LABEL[i.source]]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </td>
                  <td className={td}>{shortDateTime(i.occurredAt)}</td>
                  <td className={td}>
                    <Chip tone={SEVERITY_TONE[i.severity]}>{SEVERITY_LABEL[i.severity]}</Chip>
                  </td>
                  <td className={td}>
                    <Chip tone={INCIDENT_TONE[i.status]}>{INCIDENT_LABEL[i.status]}</Chip>
                  </td>
                  <td className={td}>{i.assignedToName ?? '-'}</td>
                </tr>
              ))}
            </Table>
            <Pager page={page} totalPages={data.totalPages} onPage={setPage} label="Pages of incidents" />
          </>
        )}
      </LoadState>
      {openId != null && (
        <IncidentDrawer
          id={openId}
          canEdit={canEdit}
          onClose={() => setOpenId(null)}
          onChanged={load.reload}
        />
      )}
      {creating && (
        <NewIncidentDialog
          onClose={() => setCreating(false)}
          onDone={() => {
            setCreating(false);
            load.reload();
          }}
        />
      )}
    </div>
  );
}
