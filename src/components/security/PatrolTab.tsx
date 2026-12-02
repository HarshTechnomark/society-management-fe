'use client';
import { useState } from 'react';
import { QrCode } from '@/components/auth/QrCode';
import { FormDialog, Section } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { todayIST } from '@/lib/indiaDate';
import { securityService } from '@/services/security.service';
import type { Checkpoint, PatrolPlan, PatrolRound } from '@/types/security';
import { LoadState, Pager, Table, td, tr } from '@/components/visitors/common';
import { fieldErrorsOf, gateError, plainError, shortDateTime, timeText } from '@/components/visitors/format';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import {
  HHMM,
  INVALID_LABEL,
  OBSERVATION_LABEL,
  ROUND_LABEL,
  ROUND_TONE,
  addDays,
  smallestGap,
} from './format';
import { PlaceSelect, usePlaces } from './pickers';

function CheckpointDialog({
  cp,
  onClose,
  onDone,
}: {
  cp: Checkpoint | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { spots } = usePlaces();
  const [name, setName] = useState(cp?.name ?? '');
  const [place, setPlace] = useState(cp ? String(cp.locationNodeId) : '');
  const [nfc, setNfc] = useState(cp?.nfcUid ?? '');
  const [instructions, setInstructions] = useState(cp?.instructions ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <FormDialog
      title={cp ? 'Edit checkpoint' : 'Add checkpoint'}
      submitLabel={cp ? 'Save' : 'Add'}
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const e: Record<string, string> = {};
        const n = name.trim();
        const tag = nfc.trim().toUpperCase();
        if (n.length < 2 || n.length > 80) e.name = 'Name: 2 to 80 characters.';
        if (!place) e.locationNodeId = 'Choose a place.';
        if (tag && !/^[0-9A-F]{8,32}$/.test(tag)) e.nfcUid = 'NFC tag: 8 to 32 hex characters.';
        setErrors(e);
        if (Object.keys(e).length) return { error: 'Check the highlighted fields.' };
        // On edit an emptied field is sent as null so the server clears it.
        const body = {
          locationNodeId: Number(place),
          name: n,
          ...(tag ? { nfcUid: tag } : cp?.nfcUid ? { nfcUid: null } : {}),
          ...(instructions.trim()
            ? { instructions: instructions.trim() }
            : cp?.instructions
              ? { instructions: null }
              : {}),
        };
        try {
          if (cp) await securityService.updateCheckpoint(cp.id, { ...body, version: cp.version });
          else await securityService.createCheckpoint(body);
          return { message: cp ? 'Checkpoint saved' : 'Checkpoint added' };
        } catch (err) {
          setErrors(fieldErrorsOf(err));
          return { error: gateError(err) };
        }
      }}
    >
      <Input
        label="Name"
        placeholder="Basement B2 pump room"
        value={name}
        onChange={e => setName(e.target.value)}
        error={errors.name}
        required
      />
      <PlaceSelect spots={spots} value={place} onChange={setPlace} error={errors.locationNodeId} />
      <Input
        label="NFC tag (optional)"
        value={nfc}
        onChange={e => setNfc(e.target.value)}
        error={errors.nfcUid}
      />
      <Input
        label="Instructions for the guard (optional)"
        value={instructions}
        onChange={e => setInstructions(e.target.value)}
        maxLength={300}
      />
    </FormDialog>
  );
}

const esc = (t: string) =>
  t.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** A print sheet with only the checkpoint QR (falls back to printing the page when pop-ups are blocked). */
export async function printCheckpointQr(cp: Checkpoint): Promise<void> {
  if (!cp.qrUrl) return;
  const win = window.open('', '_blank', 'width=600,height=760');
  if (!win) {
    window.print();
    return;
  }
  const { default: QRCode } = await import('qrcode');
  const img = await QRCode.toDataURL(cp.qrUrl, { margin: 2, width: 480, errorCorrectionLevel: 'M' });
  win.document.write(
    `<!doctype html><title>${esc(cp.name)}</title>` +
      '<body style="font-family:sans-serif;text-align:center;padding:24px">' +
      `<h1 style="font-size:28px;margin:0 0 4px">${esc(cp.name)}</h1>` +
      (cp.locationName ? `<p style="font-size:16px;margin:0 0 16px">${esc(cp.locationName)}</p>` : '') +
      `<img src="${img}" width="420" height="420" alt="">` +
      '<p style="font-size:14px">Patrol checkpoint. Scan with the gate console.</p></body>',
  );
  win.document.close();
  win.focus();
  win.print();
}

function QrModal({ cp, onClose }: { cp: Checkpoint; onClose: () => void }) {
  return (
    <Modal
      open
      onClose={onClose}
      title={cp.name}
      description={cp.locationName ?? undefined}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button onClick={() => void printCheckpointQr(cp)}>Print</Button>
        </>
      }
    >
      <div className="flex flex-col items-center gap-2">
        {cp.qrUrl ? <QrCode value={cp.qrUrl} label={`QR code of ${cp.name}`} /> : <p>No QR yet.</p>}
        <p className="text-[13px] text-muted">Stick this at the checkpoint. Guards scan it on each round.</p>
      </div>
    </Modal>
  );
}

function CheckpointsSection({ canCreate, canEdit }: { canCreate: boolean; canEdit: boolean }) {
  const toast = useToast();
  const load = useLoad(() => securityService.checkpoints({ status: 'ACTIVE', limit: 100 }), 'checkpoints');
  const [editing, setEditing] = useState<Checkpoint | 'new' | null>(null);
  const [qr, setQr] = useState<Checkpoint | null>(null);
  const [confirm, setConfirm] = useState<{ cp: Checkpoint; kind: 'archive' | 'rotate' } | null>(null);
  return (
    <Section
      title="Checkpoints"
      action={canCreate ? <Button onClick={() => setEditing('new')}>Add checkpoint</Button> : undefined}
    >
      <LoadState
        load={load}
        feature="Guard patrolling"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: 'No checkpoints',
          text: 'Add the places guards must visit on a round.',
          action: canCreate ? <Button onClick={() => setEditing('new')}>Add checkpoint</Button> : undefined,
        }}
      >
        {data => (
          <Table caption="Checkpoints" head={['Checkpoint', 'Place', 'NFC', '']}>
            {data.items.map(c => (
              <tr key={c.id} className={tr}>
                <td className={`${td} font-semibold`}>{c.name}</td>
                <td className={td}>{c.locationName ?? '-'}</td>
                <td className={td}>{c.nfcUid ?? '-'}</td>
                <td className={`${td} whitespace-nowrap text-right`}>
                  <Button size="xs" variant="glass" onClick={() => setQr(c)}>
                    Print QR
                  </Button>{' '}
                  {canEdit && (
                    <>
                      <Button size="xs" variant="ghost" onClick={() => setEditing(c)}>
                        Edit
                      </Button>{' '}
                      <Button size="xs" variant="ghost" onClick={() => setConfirm({ cp: c, kind: 'rotate' })}>
                        New QR
                      </Button>{' '}
                      <Button
                        size="xs"
                        variant="danger-soft"
                        onClick={() => setConfirm({ cp: c, kind: 'archive' })}
                      >
                        Archive
                      </Button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </LoadState>
      {editing && (
        <CheckpointDialog
          cp={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            load.reload();
          }}
        />
      )}
      {qr && <QrModal cp={qr} onClose={() => setQr(null)} />}
      <Modal
        open={confirm != null}
        onClose={() => setConfirm(null)}
        title={confirm?.kind === 'archive' ? 'Archive checkpoint' : 'New QR code'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                if (!confirm) return;
                try {
                  if (confirm.kind === 'archive')
                    await securityService.archiveCheckpoint(confirm.cp.id, { version: confirm.cp.version });
                  else await securityService.rotateToken(confirm.cp.id, { version: confirm.cp.version });
                  toast.show(
                    confirm.kind === 'archive' ? 'Checkpoint archived' : 'New QR ready. Print it again.',
                  );
                  setConfirm(null);
                  load.reload();
                } catch (e) {
                  toast.show(gateError(e), 'error');
                }
              }}
            >
              {confirm?.kind === 'archive' ? 'Archive' : 'Make new QR'}
            </Button>
          </>
        }
      >
        <p className="text-[14px]">
          {confirm?.kind === 'archive'
            ? 'Guards stop scanning this checkpoint. A plan that uses it must change first.'
            : 'The printed QR stops working. Print and stick the new one.'}
        </p>
      </Modal>
    </Section>
  );
}

/** Client checks of spec 8.6.3 (the server checks again). */
export function planErrors(plans: PatrolPlan[]): string[] {
  const out: string[] = [];
  const keys = new Set<string>();
  plans.forEach((p, i) => {
    const n = `Plan ${i + 1}`;
    if (!/^[a-z0-9-]{2,30}$/.test(p.key) || p.key === 'adhoc')
      out.push(`${n}: the key is 2 to 30 lowercase letters, digits or hyphens.`);
    if (keys.has(p.key)) out.push(`${n}: the key is used twice.`);
    keys.add(p.key);
    if (p.name.trim().length < 3 || p.name.trim().length > 60)
      out.push(`${n}: the name is 3 to 60 characters.`);
    if (p.startTimes.length < 1 || p.startTimes.length > 24 || p.startTimes.some(t => !HHMM.test(t)))
      out.push(`${n}: give 1 to 24 start times like 22:00.`);
    if (new Set(p.startTimes).size !== p.startTimes.length) out.push(`${n}: a start time is repeated.`);
    if (p.windowMinutes < 10 || p.windowMinutes > 240) out.push(`${n}: the window is 10 to 240 minutes.`);
    const gap = smallestGap(p.startTimes);
    if (gap != null && p.windowMinutes >= gap)
      out.push(`${n}: the window must be shorter than the gap between start times.`);
    if (p.checkpointIds.length < 1 || p.checkpointIds.length > 50)
      out.push(`${n}: choose 1 to 50 checkpoints.`);
  });
  if (plans.length > 10) out.push('At most 10 plans.');
  return out;
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 30);

/** Keeps the typed text (commas and spaces included) while the plan gets the parsed `HH:MM` list. */
function StartTimesInput({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(value.join(', '));
  return (
    <Input
      label="Start times"
      value={text}
      onChange={e => {
        setText(e.target.value);
        onChange(e.target.value.split(/[\s,]+/).filter(Boolean));
      }}
      hint="Like 22:00, 01:00, 04:00"
    />
  );
}

function PlansSection({ canEdit }: { canEdit: boolean }) {
  const toast = useToast();
  const load = useLoad(() => securityService.plans(), 'plans');
  const cps = useLoad(
    () => securityService.checkpoints({ status: 'ACTIVE', limit: 100 }).catch(() => null),
    'plan-cps',
  );
  const [draft, setDraft] = useState<PatrolPlan[] | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const plans = draft ?? load.data?.plans ?? [];
  const checkpoints = cps.data?.items ?? [];
  const edit = (i: number, p: Partial<PatrolPlan>) =>
    setDraft(plans.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const addPlan = () => {
    let n = plans.length + 1;
    while (plans.some(p => p.key === `plan-${n}`)) n += 1;
    setDraft([
      ...plans,
      {
        key: `plan-${n}`,
        name: '',
        startTimes: [],
        windowMinutes: 45,
        checkpointIds: [],
        ordered: false,
        active: true,
      },
    ]);
  };
  const save = async () => {
    const e = planErrors(plans);
    setProblems(e);
    if (e.length || !load.data) return;
    setSaving(true);
    try {
      await securityService.savePlans({ plans, version: load.data.version });
      toast.show('Patrol plans saved');
      setDraft(null);
      load.reload();
    } catch (err) {
      setProblems([gateError(err)]);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Section
      title="Patrol plans"
      action={
        canEdit && draft ? (
          <span className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
              Discard
            </Button>
            <Button size="sm" loading={saving} onClick={() => void save()}>
              Save plans
            </Button>
          </span>
        ) : undefined
      }
    >
      <LoadState load={load} feature="Guard patrolling">
        {() => (
          <div className="flex flex-col gap-3">
            {problems.length > 0 && (
              <Alert tone="bad">
                <ul>
                  {problems.map(p => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </Alert>
            )}
            {plans.length === 0 && (
              <EmptyState
                title="No patrol plans"
                text="Without a plan, rounds are only the ad hoc ones guards start."
                action={canEdit ? <Button onClick={addPlan}>Add plan</Button> : undefined}
              />
            )}
            {plans.map((p, i) => (
              <fieldset key={i} className="rounded-2xl bg-white/50 p-3" disabled={!canEdit}>
                <legend className="sr-only">{p.name || `Plan ${i + 1}`}</legend>
                <div className="grid gap-x-3 sm:grid-cols-3">
                  <Input
                    label="Name"
                    value={p.name}
                    onChange={e =>
                      edit(i, {
                        name: e.target.value,
                        ...(load.data?.plans.some(x => x.key === p.key) ? {} : { key: slug(e.target.value) }),
                      })
                    }
                  />
                  <StartTimesInput
                    // Remount (re-read the saved times) when plans are added, removed, discarded or saved.
                    key={`${i}:${plans.length}:${draft === null}:${load.data?.version}`}
                    value={p.startTimes}
                    onChange={t => edit(i, { startTimes: t })}
                  />
                  <Input
                    label="Window (minutes)"
                    type="number"
                    min={10}
                    max={240}
                    value={String(p.windowMinutes)}
                    onChange={e => edit(i, { windowMinutes: Number(e.target.value) })}
                  />
                </div>
                <p className="mb-1 text-[13px] font-semibold">Checkpoints</p>
                <div className="mb-2 flex flex-wrap gap-3">
                  {checkpoints.map(c => (
                    <Checkbox
                      key={c.id}
                      label={c.name}
                      checked={p.checkpointIds.includes(c.id)}
                      onChange={e =>
                        edit(i, {
                          checkpointIds: e.target.checked
                            ? [...p.checkpointIds, c.id]
                            : p.checkpointIds.filter(x => x !== c.id),
                        })
                      }
                    />
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <Checkbox
                    label="In this order"
                    checked={p.ordered}
                    onChange={e => edit(i, { ordered: e.target.checked })}
                  />
                  <Checkbox
                    label="Active"
                    checked={p.active}
                    onChange={e => edit(i, { active: e.target.checked })}
                  />
                  {canEdit && (
                    <Button
                      size="xs"
                      variant="danger-soft"
                      onClick={() => setDraft(plans.filter((_, j) => j !== i))}
                    >
                      Remove plan
                    </Button>
                  )}
                </div>
              </fieldset>
            ))}
            {canEdit && plans.length > 0 && plans.length < 10 && (
              <div>
                <Button size="sm" variant="glass" onClick={addPlan}>
                  Add plan
                </Button>
              </div>
            )}
          </div>
        )}
      </LoadState>
    </Section>
  );
}

function RoundDrawer({ id, onClose }: { id: number; onClose: () => void }) {
  const load = useLoad(() => securityService.round(id), id);
  const r = load.data;
  return (
    <Drawer
      open
      onClose={onClose}
      title={r ? `${r.planName} · ${shortDateTime(r.scheduledStart)}` : 'Patrol round'}
    >
      {load.error != null ? (
        <ErrorState error={plainError(load.error)} />
      ) : !r ? (
        <div className="skeleton h-40 w-full" aria-busy="true" aria-label="Loading" />
      ) : (
        <>
          <p className="mb-3 flex flex-wrap items-center gap-2 text-[14px]">
            <Chip tone={ROUND_TONE[r.status]}>{ROUND_LABEL[r.status]}</Chip>
            {r.validScanCount} of {r.expectedCount} checkpoints
            {r.startedByName ? ` · ${r.startedByName}` : ''}
          </p>
          {r.checkpoints.length > 0 && (
            <ul aria-label="Checkpoints of the round" className="mb-3 flex flex-wrap gap-1.5">
              {r.checkpoints.map(c => (
                <li key={c.id}>
                  <Chip
                    tone={
                      c.valid
                        ? 'ok'
                        : c.scanned
                          ? 'warn'
                          : r.status === 'MISSED' || r.status === 'PARTIAL'
                            ? 'bad'
                            : 'neutral'
                    }
                  >
                    {c.name}: {c.valid ? 'scanned' : c.scanned ? 'not valid' : 'not scanned'}
                  </Chip>
                </li>
              ))}
            </ul>
          )}
          {r.scans.length === 0 ? (
            <p className="text-[14px] text-muted">No scans.</p>
          ) : (
            <ol aria-label="Scans" className="flex flex-col gap-2">
              {r.scans.map(s => (
                <li key={s.id} className="rounded-xl bg-white/50 p-2.5 text-[14px]">
                  <span className="flex flex-wrap items-center gap-2 font-semibold">
                    {s.checkpointName}
                    {!s.isValid && (
                      <Chip tone="bad">{INVALID_LABEL[s.invalidReason ?? ''] ?? 'Not valid'}</Chip>
                    )}
                    {s.outOfOrder && <Chip tone="warn">Out of order</Chip>}
                  </span>
                  <span className="block text-[12.5px] text-muted">
                    {[
                      timeText(s.scannedAt),
                      s.guardName,
                      s.distanceMeters != null ? `${s.distanceMeters} m away` : null,
                      OBSERVATION_LABEL[s.observation] ?? s.observation,
                      s.note,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  {s.photoUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={s.photoUrl}
                      alt={`Photo at ${s.checkpointName}`}
                      className="mt-2 max-h-40 rounded-xl"
                    />
                  )}
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </Drawer>
  );
}

function RoundsSection() {
  const [from, setFrom] = useState(() => addDays(todayIST(), -6));
  const [to, setTo] = useState(() => todayIST());
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<PatrolRound | null>(null);
  // 8.6.4: `from` and `to` are ISO instants with an offset (India days), at most 31 days apart.
  const query = {
    from: `${from}T00:00:00+05:30`,
    to: `${to}T23:59:59+05:30`,
    sortBy: 'scheduledStart' as const,
    sortOrder: 'desc' as const,
    page,
    limit: 20,
  };
  // Checked here so the API never answers RANGE_TOO_LARGE: from 00:00 to 23:59:59 of `to` must fit in 31 days.
  const rangeError =
    !from || !to
      ? 'Choose both dates.'
      : to < from
        ? 'To must be on or after From.'
        : Date.parse(to) - Date.parse(from) > 30 * 86400000
          ? 'Choose a range of up to 31 days.'
          : null;
  const load = useLoad(
    () => (rangeError ? Promise.reject(new Error(rangeError)) : securityService.rounds(query)),
    JSON.stringify(query),
  );
  return (
    <Section title="Rounds">
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Input
          label="From"
          type="date"
          value={from}
          onChange={e => {
            setFrom(e.target.value);
            setPage(1);
          }}
        />
        <Input
          label="To"
          type="date"
          value={to}
          onChange={e => {
            setTo(e.target.value);
            setPage(1);
          }}
          hint="Up to 31 days"
          error={rangeError}
        />
      </div>
      {!rangeError && (
        <LoadState
          load={load}
          feature="Guard patrolling"
          isEmpty={d => d.items.length === 0}
          empty={{ title: 'No rounds in these days' }}
        >
          {data => (
            <>
              <p className="mb-2 text-[14px]" data-testid="compliance">
                Compliance {data.compliance.scanPct == null ? '-' : `${data.compliance.scanPct}%`} ·{' '}
                {data.compliance.completed} completed · {data.compliance.partial} partial ·{' '}
                {data.compliance.missed} missed
              </p>
              <Table caption="Patrol rounds" head={['Round', 'Starts', 'Checkpoints', 'Status']}>
                {data.items.map(r => (
                  <tr
                    key={r.id}
                    className={`${tr} cursor-pointer hover:bg-white/40`}
                    onClick={() => setOpen(r)}
                  >
                    <td className={td}>
                      <button
                        type="button"
                        className="text-left font-semibold underline-offset-2 hover:underline"
                        onClick={e => {
                          e.stopPropagation();
                          setOpen(r);
                        }}
                      >
                        {r.planName}
                      </button>
                    </td>
                    <td className={td}>{shortDateTime(r.scheduledStart)}</td>
                    <td className={td}>
                      {r.validScanCount} of {r.expectedCount} (
                      {r.expectedCount ? Math.round((100 * r.validScanCount) / r.expectedCount) : 0}%)
                    </td>
                    <td className={td}>
                      <Chip tone={ROUND_TONE[r.status]}>{ROUND_LABEL[r.status]}</Chip>
                    </td>
                  </tr>
                ))}
              </Table>
              <Pager page={page} totalPages={data.totalPages} onPage={setPage} label="Pages of rounds" />
            </>
          )}
        </LoadState>
      )}
      {open && <RoundDrawer id={open.id} onClose={() => setOpen(null)} />}
    </Section>
  );
}

/** Patrol tab (spec 11.3): checkpoints with Print QR, plans editor, rounds with compliance and a round drawer. */
export function PatrolTab({ canCreate, canEdit }: { canCreate: boolean; canEdit: boolean }) {
  return (
    <div>
      <CheckpointsSection canCreate={canCreate} canEdit={canEdit} />
      <PlansSection canEdit={canEdit} />
      <RoundsSection />
    </div>
  );
}
