'use client';
import { useState } from 'react';
import { ErrorState } from '@/components/common/ErrorState';
import { FlatPicker, FormDialog, KV, Section } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { securityService } from '@/services/security.service';
import type { SosAlert, SosCategory } from '@/types/security';
import { LoadState, Pager, Table, td, tr, usePolled } from '@/components/visitors/common';
import { age, gateError, plainError, shortDateTime } from '@/components/visitors/format';
import { RESPONDER_LABEL, SOS_CATEGORY_LABEL, SOS_LABEL, SOS_TONE } from './format';
import { PlaceSelect, usePlaces } from './pickers';

const isOpen = (s: SosAlert) => s.status === 'RAISED' || s.status === 'ACKNOWLEDGED';

function RaiseSosDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { spots } = usePlaces();
  const [category, setCategory] = useState<SosCategory>('SECURITY');
  const [where, setWhere] = useState<'flat' | 'place'>('flat');
  const [unitId, setUnitId] = useState<number | null>(null);
  const [place, setPlace] = useState('');
  const [note, setNote] = useState('');
  const [broadcast, setBroadcast] = useState(false);
  return (
    <FormDialog
      title="Raise SOS"
      description="Guards on duty and the committee are alerted at once."
      submitLabel="Raise SOS"
      variant="danger"
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        if (where === 'flat' && !unitId) return { error: 'Choose the flat.' };
        if (where === 'place' && !place) return { error: 'Choose the place.' };
        try {
          const r = await securityService.raiseSos({
            category,
            ...(where === 'flat' && unitId ? { unitId } : {}),
            ...(where === 'place' ? { locationNodeId: Number(place) } : {}),
            ...(note.trim() ? { note: note.trim() } : {}),
            ...(broadcast ? { startBroadcast: true } : {}),
          });
          return {
            message: r.duplicate
              ? 'An SOS is already open for this flat.'
              : `SOS raised. ${r.notified.guardsOnDuty} guards and ${r.notified.committee} committee members alerted.`,
          };
        } catch (e) {
          return { error: gateError(e) };
        }
      }}
    >
      <Select
        label="What happened"
        value={category}
        onChange={e => setCategory(e.target.value as SosCategory)}
        options={(Object.keys(SOS_CATEGORY_LABEL) as SosCategory[]).map(c => ({
          value: c,
          label: SOS_CATEGORY_LABEL[c],
        }))}
      />
      <Select
        label="Where"
        value={where}
        onChange={e => setWhere(e.target.value as 'flat' | 'place')}
        options={[
          { value: 'flat', label: 'A flat' },
          { value: 'place', label: 'A common place' },
        ]}
      />
      {where === 'flat' ? (
        <FlatPicker value={unitId} onChange={id => setUnitId(id)} />
      ) : (
        <PlaceSelect spots={spots} value={place} onChange={setPlace} />
      )}
      <Input label="Note (optional)" value={note} onChange={e => setNote(e.target.value)} maxLength={300} />
      <Checkbox
        label={category === 'FIRE' ? 'Alert all residents (always on for fire)' : 'Also alert all residents'}
        checked={broadcast || category === 'FIRE'}
        disabled={category === 'FIRE'}
        onChange={e => setBroadcast(e.target.checked)}
      />
    </FormDialog>
  );
}

function ResolveDialog({ sos, onClose, onDone }: { sos: SosAlert; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [outcome, setOutcome] = useState<'RESOLVED' | 'FALSE_ALARM'>('RESOLVED');
  const [note, setNote] = useState('');
  const [incident, setIncident] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      open
      onClose={onClose}
      title="Resolve SOS"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={busy}
            onClick={async () => {
              const n = note.trim();
              if (n.length < 3 || n.length > 1000)
                return setError('Write what happened (3 to 1000 characters).');
              setBusy(true);
              try {
                await securityService.resolveSos(sos.id, {
                  outcome,
                  note: n,
                  ...(incident ? { createIncident: true } : {}),
                });
                toast.show(outcome === 'FALSE_ALARM' ? 'Marked as false alarm' : 'SOS resolved');
                onDone();
              } catch (e) {
                setError(gateError(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            Resolve
          </Button>
        </>
      }
    >
      {error && (
        <Alert tone="bad" className="mb-3">
          {error}
        </Alert>
      )}
      <Select
        label="Outcome"
        value={outcome}
        onChange={e => setOutcome(e.target.value as 'RESOLVED' | 'FALSE_ALARM')}
        options={[
          { value: 'RESOLVED', label: 'Resolved' },
          { value: 'FALSE_ALARM', label: 'False alarm' },
        ]}
      />
      <Textarea label="Note" value={note} onChange={e => setNote(e.target.value)} rows={3} />
      <Checkbox
        label="Create an incident report"
        checked={incident}
        onChange={e => setIncident(e.target.checked)}
      />
    </Modal>
  );
}

function EmergencyProfilesBlock({ sosId }: { sosId: number }) {
  const load = useLoad(() => securityService.emergencyProfiles(sosId).catch(() => null), `ep-${sosId}`);
  if (load.loading) return <div className="skeleton h-16 w-full" aria-busy="true" aria-label="Loading" />;
  if (!load.data || load.data.people.length === 0)
    return <p className="text-[13px] text-muted">No emergency profiles for this flat.</p>;
  return (
    <ul aria-label="Emergency profiles" className="flex flex-col gap-2">
      {load.data.people.map((p, i) => (
        <li key={i} className="rounded-xl bg-white/60 p-2.5 text-[14px]">
          <span className="block font-semibold">
            {p.name}
            {p.age != null ? `, ${p.age}` : ''}
            {p.bloodGroup ? ` · ${p.bloodGroup.replace('_POS', '+').replace('_NEG', '-')}` : ''}
          </span>
          <span className="block text-[12.5px] text-muted">
            {[p.mobilityNote, p.medicalNotes, p.preferredHospital].filter(Boolean).join(' · ')}
          </span>
          {p.contacts.map(c => (
            <a key={c.mobile} href={`tel:${c.mobile}`} className="mr-3 text-[13px] font-semibold underline">
              {c.name} ({c.relation}) {c.mobile}
            </a>
          ))}
        </li>
      ))}
    </ul>
  );
}

function SosDrawer({ id, onClose }: { id: number; onClose: () => void }) {
  const load = useLoad(() => securityService.sos(id), id);
  const s = load.data;
  return (
    <Drawer open onClose={onClose} title={s ? `SOS ${SOS_CATEGORY_LABEL[s.category]}` : 'SOS'}>
      {load.error != null ? (
        <ErrorState error={plainError(load.error)} />
      ) : !s ? (
        <div className="skeleton h-40 w-full" aria-busy="true" aria-label="Loading" />
      ) : (
        <>
          <dl className="mb-4">
            <KV label="Status">
              <Chip tone={SOS_TONE[s.status]}>{SOS_LABEL[s.status]}</Chip>
            </KV>
            <KV label="Where">{s.unitLabel ?? s.locationName ?? '-'}</KV>
            <KV label="Raised by">{s.raisedByName ?? '-'}</KV>
            <KV label="Raised">{shortDateTime(s.createdAt)}</KV>
            <KV label="Responder">
              {s.acknowledgedByName
                ? `${s.acknowledgedByName}${s.responderStatus ? ` · ${RESPONDER_LABEL[s.responderStatus]}` : ''}`
                : '-'}
            </KV>
            {s.note && <KV label="Note">{s.note}</KV>}
            {s.resolutionNote && <KV label="Resolution">{s.resolutionNote}</KV>}
          </dl>
          <Section title="Timeline">
            <ol aria-label="SOS timeline" className="flex flex-col gap-2">
              {s.timeline.map((t, i) => (
                <li key={i} className="text-[14px]">
                  <span className="font-semibold">{t.label}</span>
                  <span className="block text-[12.5px] text-muted">
                    {[shortDateTime(t.at), t.byName, t.note].filter(Boolean).join(' · ')}
                  </span>
                </li>
              ))}
            </ol>
          </Section>
          {isOpen(s) && s.unitId != null && (
            <Section title="Emergency profiles">
              <EmergencyProfilesBlock sosId={s.id} />
            </Section>
          )}
        </>
      )}
    </Drawer>
  );
}

/** SOS tab (spec 11.3): open alerts on top in red with Acknowledge and Resolve, history, detail drawer. */
export function SosTab({ canEdit }: { canEdit: boolean }) {
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<number | null>(null);
  const [resolving, setResolving] = useState<SosAlert | null>(null);
  const [raising, setRaising] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const active = usePolled(
    async background => {
      const [raised, acked] = await Promise.all([
        securityService.sosList({ status: 'RAISED', sortOrder: 'asc', limit: 50 }, { background }),
        securityService.sosList({ status: 'ACKNOWLEDGED', sortOrder: 'asc', limit: 50 }, { background }),
      ]);
      return [...raised.items, ...acked.items];
    },
    'sos-open',
    15000,
  );
  const historyQuery = { sortBy: 'createdAt' as const, sortOrder: 'desc' as const, page, limit: 20 };
  const history = useLoad(() => securityService.sosList(historyQuery), JSON.stringify(historyQuery));
  const refresh = () => {
    active.reload();
    history.reload();
  };
  const acknowledge = async (s: SosAlert) => {
    setBusy(s.id);
    try {
      await securityService.acknowledgeSos(s.id);
      toast.show('SOS acknowledged');
      refresh();
    } catch (e) {
      toast.show(gateError(e), 'error');
      refresh();
    } finally {
      setBusy(null);
    }
  };
  return (
    <div>
      <div className="mb-3 flex justify-end">
        {canEdit && (
          <Button variant="danger" onClick={() => setRaising(true)}>
            Raise SOS
          </Button>
        )}
      </div>
      {active.data && active.data.length > 0 && (
        <ul aria-label="Open SOS alerts" className="mb-4 flex flex-col gap-2">
          {active.data.map(s => (
            <li key={s.id} role="alert" className="rounded-2xl bg-[#f6dcda] p-3 text-[#8a1d17]">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <button type="button" className="text-left" onClick={() => setOpenId(s.id)}>
                  <span className="block text-[15px] font-bold">
                    SOS {SOS_CATEGORY_LABEL[s.category]} · {s.unitLabel ?? s.locationName ?? 'Society'}
                  </span>
                  <span className="block text-[13px]">
                    {[
                      `${age(s.createdAt)} ago`,
                      s.raisedByName,
                      s.status === 'ACKNOWLEDGED'
                        ? `${s.acknowledgedByName ?? 'Someone'} responding${s.responderStatus ? ` (${RESPONDER_LABEL[s.responderStatus]})` : ''}`
                        : s.escalationLevel > 0
                          ? `Escalated ${s.escalationLevel} times`
                          : 'Not acknowledged',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </button>
                {canEdit && (
                  <span className="flex gap-2">
                    {s.status === 'RAISED' && (
                      <Button
                        size="sm"
                        variant="danger"
                        loading={busy === s.id}
                        onClick={() => void acknowledge(s)}
                      >
                        Acknowledge
                      </Button>
                    )}
                    <Button size="sm" variant="glass" onClick={() => setResolving(s)}>
                      Resolve
                    </Button>
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {active.data && active.data.length === 0 && (
        <p className="mb-3 text-[14px] text-muted">No open SOS alerts.</p>
      )}
      {active.error != null && (
        <div className="mb-4">
          <ErrorState
            error={plainError(active.error)}
            action={
              <Button size="sm" onClick={active.reload}>
                Try again
              </Button>
            }
          />
        </div>
      )}
      {active.loading && !active.data && (
        <div className="skeleton mb-4 h-16 w-full" aria-busy="true" aria-label="Loading open alerts" />
      )}
      <h3 className="mb-2 text-[14px] font-bold uppercase tracking-wide text-muted">History</h3>
      <LoadState
        load={history}
        feature="SOS"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: 'No SOS alerts yet',
          text: 'Alerts raised by residents, guards or the office show here.',
          action: canEdit ? (
            <Button variant="danger" onClick={() => setRaising(true)}>
              Raise SOS
            </Button>
          ) : undefined,
        }}
      >
        {data => (
          <>
            <Table caption="SOS history" head={['Alert', 'Raised', 'Responder', 'Status']}>
              {data.items.map(s => (
                <tr
                  key={s.id}
                  className={`${tr} cursor-pointer hover:bg-white/40`}
                  onClick={() => setOpenId(s.id)}
                >
                  <td className={td}>
                    <button
                      type="button"
                      className="block text-left font-semibold underline-offset-2 hover:underline"
                      onClick={e => {
                        e.stopPropagation();
                        setOpenId(s.id);
                      }}
                    >
                      {SOS_CATEGORY_LABEL[s.category]} · {s.unitLabel ?? s.locationName ?? '-'}
                    </button>
                    <span className="block text-[12.5px] text-muted">{s.raisedByName ?? ''}</span>
                  </td>
                  <td className={td}>{shortDateTime(s.createdAt)}</td>
                  <td className={td}>{s.acknowledgedByName ?? '-'}</td>
                  <td className={td}>
                    <Chip tone={SOS_TONE[s.status]}>{SOS_LABEL[s.status]}</Chip>
                  </td>
                </tr>
              ))}
            </Table>
            <Pager page={page} totalPages={data.totalPages} onPage={setPage} label="Pages of SOS alerts" />
          </>
        )}
      </LoadState>
      {openId != null && <SosDrawer id={openId} onClose={() => setOpenId(null)} />}
      {resolving && (
        <ResolveDialog
          sos={resolving}
          onClose={() => setResolving(null)}
          onDone={() => {
            setResolving(null);
            refresh();
          }}
        />
      )}
      {raising && (
        <RaiseSosDialog
          onClose={() => setRaising(false)}
          onDone={() => {
            setRaising(false);
            refresh();
          }}
        />
      )}
    </div>
  );
}
