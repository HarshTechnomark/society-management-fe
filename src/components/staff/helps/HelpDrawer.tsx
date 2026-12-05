'use client';
import { useState, type ReactNode } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { ErrorState } from '@/components/common/ErrorState';
import { KV, Section } from '@/components/residents/common';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { shortDateTime } from '@/components/visitors/format';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { useToast } from '@/components/ui/Toast';
import { useReadableFeature } from '@/lib/entitlements';
import { domesticHelpService as svc } from '@/services/staff.helps';
import type { HelpDetail, HelpLink } from '@/types/staff';
import {
  END_REASON_LABEL,
  HELP_STATUS_CHIP,
  HELP_TYPE_LABEL,
  LINK_STATUS_CHIP,
  LEAVE_STATUS_CHIP,
  REVIEW_STATUS_CHIP,
  STAFF_FEATURE,
  VERIFICATION_CHIP,
  VERIFICATION_TYPE_LABEL,
  isPlanError,
  isStale,
  maskLabel,
  plainStaffError,
  ratingLabel,
  slotLabel,
  staffError,
} from '../format';
import { useHelpDetail, useStaffCaps } from '../hooks';
import { CredentialDialog } from './CredentialDialog';
import { AbsenceDialog, EditHelpDialog, LinkDialog } from './HelpDialogs';
import { actionsFor, dayText, linkOpen } from './helpForm';

type Dialog =
  | {
      kind: 'reject' | 'suspend' | 'blacklist' | 'unblacklist' | 'delete' | 'edit' | 'credential' | 'absence';
    }
  | { kind: 'addLink' }
  | { kind: 'editLink' | 'endLink'; link: HelpLink }
  | null;

const ADDED_VIA = { RESIDENT: 'Resident', ADMIN: 'Office' } as const;
const GENDER = { MALE: 'Male', FEMALE: 'Female', OTHER: 'Other', UNDISCLOSED: 'Not given' } as const;

function Stars({ n }: { n: number }) {
  return (
    <span aria-label={`${n} of 5 stars`} className="text-gold">
      {'★'.repeat(n)}
      <span className="text-muted">{'★'.repeat(Math.max(0, 5 - n))}</span>
    </span>
  );
}

function LinkCard({ link, actions }: { link: HelpLink; actions?: ReactNode }) {
  const [label, tone] = LINK_STATUS_CHIP[link.status];
  const slots = [slotLabel(link.slot1From, link.slot1To), slotLabel(link.slot2From, link.slot2To)]
    .filter(Boolean)
    .join(', ');
  const switches = [
    link.notifyOnEntry && 'entry alerts',
    link.notifyOnExit && 'exit alerts',
    link.absenceAlert &&
      `not-come alert${link.absenceGraceMinutes != null ? ` after ${link.absenceGraceMinutes} min` : ''}`,
  ].filter(Boolean);
  return (
    <li className="border-b border-[var(--line)] py-2.5 last:border-0" aria-label={`Flat ${link.unitLabel}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">{link.unitLabel}</span>
        <Chip tone={tone}>{label}</Chip>
      </div>
      <p className="text-[13.5px]">
        {maskLabel(link.workDaysMask)} · {slots}
      </p>
      <p className="text-[12.5px] text-muted">
        {switches.length ? `With ${switches.join(', ')}` : 'No alerts'}
        {link.startDate ? ` · since ${dayText(link.startDate)}` : ''}
        {link.endDate ? ` · ended ${dayText(link.endDate)}` : ''}
        {link.endReason ? ` (${END_REASON_LABEL[link.endReason]})` : ''}
      </p>
      {actions && <div className="mt-1.5 flex gap-2">{actions}</div>}
    </li>
  );
}

/**
 * Help drawer (spec 11.1): details with "Show contact", flats served (schedule per flat; add, edit, end),
 * verifications, rating and reviews (Premium), absences (Premium), recent visits, the credential card, and the 6.2
 * actions in the footer: Approve / Reject, Edit, Suspend / Reactivate, Blacklist / Unblacklist, Delete.
 */
export function HelpDrawer({
  id,
  onClose,
  onChanged,
}: {
  id: number;
  onClose: () => void;
  onChanged: () => void;
}) {
  const caps = useStaffCaps();
  const reviewsRead = useReadableFeature(STAFF_FEATURE.reviews);
  const absencesRead = useReadableFeature(STAFF_FEATURE.absences);
  const toast = useToast();
  const [reveal, setReveal] = useState(false);
  const load = useHelpDetail(id, reveal);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const after = (done: string) => {
    toast.show(done);
    setDialog(null);
    setStale(false);
    load.reload();
    onChanged();
  };
  const fail = (e: unknown) => {
    if (isStale(e)) {
      setDialog(null);
      setStale(true);
    } else toast.show(staffError(e), 'error');
  };
  const run = async (key: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(key);
    try {
      await fn();
      after(done);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };
  const h: HelpDetail | null = load.data;
  let body: ReactNode;
  if (load.error != null) {
    body = isPlanError(load.error) ? (
      <PlanLocked title="Domestic help" />
    ) : (
      <ErrorState
        error={plainStaffError(load.error)}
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
  } else if (!h) {
    body = (
      <div aria-busy="true" aria-label="Loading">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="skeleton mb-2 h-12 w-full" />
        ))}
      </div>
    );
  } else {
    const can = actionsFor(h.status);
    const [statusLabel, statusTone] = HELP_STATUS_CHIP[h.status];
    const [verLabel, verTone] = VERIFICATION_CHIP[h.verificationStatus];
    const linkWrite = caps.help.link;
    const openLinks = h.links.filter(l => linkOpen(l.status));
    const pastLinks = h.links.filter(l => !linkOpen(l.status));
    body = (
      <>
        {stale && (
          <div className="mb-3">
            <Alert tone="warn">
              Someone else changed this help.{' '}
              <Button size="xs" variant="glass" onClick={() => (setStale(false), load.reload())}>
                Reload
              </Button>
            </Alert>
          </div>
        )}
        <div className="mb-4">
          <p className="text-[20px] font-bold">{h.name}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <Chip tone="neutral">{HELP_TYPE_LABEL[h.helpType]}</Chip>
            <Chip tone={statusTone}>{statusLabel}</Chip>
            <Chip tone={verTone}>Police: {verLabel}</Chip>
            {h.insideNow && <Chip tone="info">Inside now</Chip>}
          </div>
          {h.statusReason && <p className="mt-2 text-[13px] text-muted">Reason: {h.statusReason}</p>}
        </div>
        {h.status === 'PENDING_APPROVAL' && (
          <div className="mb-3">
            <Alert tone="warn">
              Added by a resident and waiting for approval. The gate refuses her until she is approved.
            </Alert>
          </div>
        )}
        <Section title="Details">
          <dl>
            <KV label="Mobile">
              {h.mobile ?? 'Not given'}
              {caps.help.reveal && !reveal && h.mobile && (
                <Button size="xs" variant="glass" className="ml-2" onClick={() => setReveal(true)}>
                  Show contact
                </Button>
              )}
            </KV>
            <KV label="Gender">{h.gender ? GENDER[h.gender] : '-'}</KV>
            <KV label="Emergency contact">
              {[h.emergencyContactName, h.emergencyContactMobile].filter(Boolean).join(', ') || '-'}
            </KV>
            <KV label="Address">{h.address ?? '-'}</KV>
            <KV label="Added by">{h.addedVia ? ADDED_VIA[h.addedVia] : '-'}</KV>
            {h.approvedAt && <KV label="Approved">{shortDateTime(h.approvedAt)}</KV>}
          </dl>
        </Section>
        <Section
          title="Flats served"
          action={
            linkWrite && can.includes('link') ? (
              <Button size="xs" variant="glass" onClick={() => setDialog({ kind: 'addLink' })}>
                Add a flat
              </Button>
            ) : undefined
          }
        >
          {h.links.length === 0 ? (
            <p className="text-[14px] text-muted">Not working for any flat.</p>
          ) : (
            <ul className="text-[14px]">
              {[...openLinks, ...pastLinks].map(l => (
                <LinkCard
                  key={l.linkId}
                  link={l}
                  actions={
                    linkWrite && linkOpen(l.status) ? (
                      <>
                        <Button
                          size="xs"
                          variant="glass"
                          aria-label={`Edit schedule for ${l.unitLabel}`}
                          onClick={() => setDialog({ kind: 'editLink', link: l })}
                        >
                          Edit schedule
                        </Button>
                        <Button
                          size="xs"
                          variant="danger-soft"
                          aria-label={`End link with ${l.unitLabel}`}
                          onClick={() => setDialog({ kind: 'endLink', link: l })}
                        >
                          End link
                        </Button>
                      </>
                    ) : undefined
                  }
                />
              ))}
            </ul>
          )}
        </Section>
        <Section title="Verifications">
          {h.currentVerifications.length === 0 ? (
            <p className="text-[14px] text-muted">No documents on record.</p>
          ) : (
            <ul className="text-[14px]">
              {h.currentVerifications.map(v => {
                const [l, t] = VERIFICATION_CHIP[v.status];
                return (
                  <li
                    key={`${v.verificationType}-${v.id}`}
                    className="flex items-center justify-between py-1"
                  >
                    <span>
                      {VERIFICATION_TYPE_LABEL[v.verificationType]}
                      {v.expiresOn ? ` · expires ${dayText(v.expiresOn)}` : ''}
                    </span>
                    <Chip tone={t}>{l}</Chip>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
        {reviewsRead && (
          <Section title="Rating and reviews">
            <p className="mb-1 text-[14px] font-semibold">{ratingLabel(h.ratingAvg, h.ratingCount)}</p>
            {h.reviews.length === 0 ? (
              <p className="text-[14px] text-muted">No reviews yet.</p>
            ) : (
              <ul className="text-[14px]">
                {h.reviews.map(r => {
                  const [l, t] = REVIEW_STATUS_CHIP[r.reviewStatus];
                  return (
                    <li key={r.linkId} className="border-b border-[var(--line)] py-1.5 last:border-0">
                      <div className="flex items-center justify-between gap-2">
                        <Stars n={r.ratingStars} />
                        <Chip tone={t}>{l}</Chip>
                      </div>
                      {r.reviewText && <p>{r.reviewText}</p>}
                      <p className="text-[12.5px] text-muted">
                        {r.unitLabel ?? ''}
                        {r.reviewedAt ? ` · ${shortDateTime(r.reviewedAt)}` : ''}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>
        )}
        {absencesRead && (
          <Section
            title="Absences"
            action={
              caps.help.absences && can.includes('absence') ? (
                <Button size="xs" variant="glass" onClick={() => setDialog({ kind: 'absence' })}>
                  Add absence
                </Button>
              ) : undefined
            }
          >
            {h.upcomingAbsences.length === 0 ? (
              <p className="text-[14px] text-muted">No upcoming absence.</p>
            ) : (
              <ul className="text-[14px]">
                {h.upcomingAbsences.map(a => {
                  const [l, t] = LEAVE_STATUS_CHIP[a.leaveStatus];
                  return (
                    <li key={a.id} className="flex items-center justify-between gap-2 py-1">
                      <span>
                        {a.fromDate === a.toDate
                          ? dayText(a.fromDate)
                          : `${dayText(a.fromDate)} to ${dayText(a.toDate)}`}
                        {a.reason ? ` · ${a.reason}` : ''}
                      </span>
                      <Chip tone={t}>{l}</Chip>
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>
        )}
        <Section title="Recent visits">
          {h.recentVisits.length === 0 ? (
            <p className="text-[14px] text-muted">No visits yet.</p>
          ) : (
            <ul className="text-[14px]">
              {h.recentVisits.map((v, i) => (
                <li key={v.id ?? i} className="flex flex-wrap items-center justify-between gap-2 py-1">
                  <span>
                    {shortDateTime(v.inAt)}
                    {v.outAt ? ` to ${shortDateTime(v.outAt)}` : ''}
                  </span>
                  <span className="flex gap-1">
                    {!v.outAt && !v.missingExit && <Chip tone="info">Inside</Chip>}
                    {v.missingExit && <Chip tone="warn">No exit</Chip>}
                    {v.isOfflineCapture && <Chip tone="neutral">Offline</Chip>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
        {caps.help.edit && can.includes('credential') && (
          <Section title="Credential card">
            <Button variant="glass" onClick={() => setDialog({ kind: 'credential' })}>
              Show passcode and QR
            </Button>
          </Section>
        )}
      </>
    );
  }

  const footer =
    h && load.error == null
      ? (() => {
          const can = actionsFor(h.status);
          return (
            <div className="flex flex-wrap justify-end gap-2">
              {caps.help.approve && can.includes('reject') && (
                <Button variant="danger-soft" onClick={() => setDialog({ kind: 'reject' })}>
                  Reject
                </Button>
              )}
              {caps.help.approve && can.includes('approve') && (
                <Button
                  loading={busy === 'approve'}
                  onClick={() =>
                    void run(
                      'approve',
                      () => svc.approve(h.id, { version: h.version }),
                      `${h.name} approved.`,
                    )
                  }
                >
                  Approve
                </Button>
              )}
              {caps.help.edit && can.includes('edit') && (
                <Button variant="glass" onClick={() => setDialog({ kind: 'edit' })}>
                  Edit
                </Button>
              )}
              {caps.help.edit && can.includes('suspend') && (
                <Button variant="glass" onClick={() => setDialog({ kind: 'suspend' })}>
                  Suspend
                </Button>
              )}
              {caps.help.edit && can.includes('reactivate') && (
                <Button
                  loading={busy === 'reactivate'}
                  onClick={() =>
                    void run(
                      'reactivate',
                      () => svc.reactivate(h.id, { version: h.version }),
                      `${h.name} reactivated.`,
                    )
                  }
                >
                  Reactivate
                </Button>
              )}
              {caps.help.blacklist && can.includes('blacklist') && (
                <Button variant="danger-soft" onClick={() => setDialog({ kind: 'blacklist' })}>
                  Blacklist
                </Button>
              )}
              {caps.help.blacklist && can.includes('unblacklist') && (
                <Button variant="glass" onClick={() => setDialog({ kind: 'unblacklist' })}>
                  Unblacklist
                </Button>
              )}
              {caps.help.delete && can.includes('delete') && (
                <Button variant="ghost" onClick={() => setDialog({ kind: 'delete' })}>
                  Delete
                </Button>
              )}
            </div>
          );
        })()
      : undefined;

  const k = dialog?.kind;
  return (
    <>
      <Drawer open onClose={onClose} title="Domestic help" footer={footer} size={640}>
        {body}
      </Drawer>
      {h && (
        <>
          <ConfirmReason
            open={k === 'reject'}
            title={`Reject ${h.name}`}
            description="Her flat links are rejected too and the resident who added her is told."
            confirmLabel="Reject"
            maxLength={300}
            onCancel={() => setDialog(null)}
            onConfirm={reason =>
              run('reject', () => svc.reject(h.id, { reason, version: h.version }), `${h.name} rejected.`)
            }
          />
          <ConfirmReason
            open={k === 'suspend'}
            title={`Suspend ${h.name}`}
            description="The gate refuses her until she is reactivated. Her flats stay linked."
            confirmLabel="Suspend"
            maxLength={300}
            onCancel={() => setDialog(null)}
            onConfirm={reason =>
              run('suspend', () => svc.suspend(h.id, { reason, version: h.version }), `${h.name} suspended.`)
            }
          />
          <ConfirmReason
            open={k === 'blacklist'}
            title={`Blacklist ${h.name}`}
            description="The gate blocks her and security is alerted if she tries to enter. The flats she serves are told."
            confirmLabel="Blacklist"
            maxLength={300}
            onCancel={() => setDialog(null)}
            onConfirm={reason =>
              run(
                'blacklist',
                () => svc.blacklist(h.id, { reason, version: h.version }),
                `${h.name} blacklisted.`,
              )
            }
          />
          <ConfirmReason
            open={k === 'unblacklist'}
            title={`Unblacklist ${h.name}`}
            description="She becomes suspended; reactivate her to let her in again."
            confirmLabel="Unblacklist"
            variant="primary"
            maxLength={300}
            onCancel={() => setDialog(null)}
            onConfirm={reason =>
              run(
                'unblacklist',
                () => svc.unblacklist(h.id, { reason, version: h.version }),
                `${h.name} removed from the blacklist.`,
              )
            }
          />
          <ConfirmReason
            open={k === 'delete'}
            title={`Delete ${h.name}`}
            description="Only a help with no visits or documents on record can be deleted. Her flat links end."
            confirmLabel="Delete"
            maxLength={300}
            onCancel={() => setDialog(null)}
            onConfirm={async reason => {
              try {
                await svc.remove(h.id, { reason, version: h.version });
                toast.show(`${h.name} deleted.`);
                setDialog(null);
                onChanged();
                onClose();
              } catch (e) {
                fail(e);
              }
            }}
          />
          {dialog?.kind === 'endLink' && (
            <ConfirmReason
              open
              title={`End link with ${dialog.link.unitLabel}`}
              description="The flat is told. If this was her last flat she becomes inactive."
              confirmLabel="End link"
              maxLength={300}
              onCancel={() => setDialog(null)}
              onConfirm={reason =>
                run(
                  'endLink',
                  () => svc.endLink(dialog.link.linkId, { reason, version: dialog.link.version }),
                  `Link with ${dialog.link.unitLabel} ended.`,
                )
              }
            />
          )}
          {k === 'edit' && (
            <EditHelpDialog
              help={h}
              onClose={() => setDialog(null)}
              onDone={() => {
                setDialog(null);
                load.reload();
                onChanged();
              }}
            />
          )}
          {(dialog?.kind === 'addLink' || dialog?.kind === 'editLink') && (
            <LinkDialog
              helpId={h.id}
              helpName={h.name}
              link={dialog.kind === 'editLink' ? dialog.link : undefined}
              onClose={() => setDialog(null)}
              onDone={() => {
                setDialog(null);
                load.reload();
                onChanged();
              }}
            />
          )}
          {k === 'absence' && (
            <AbsenceDialog
              help={h}
              onClose={() => setDialog(null)}
              onDone={() => {
                setDialog(null);
                load.reload();
              }}
            />
          )}
          {k === 'credential' && (
            <CredentialDialog
              help={h}
              canRegenerate={caps.help.edit}
              onClose={() => setDialog(null)}
              onChanged={() => load.reload()}
            />
          )}
        </>
      )}
    </>
  );
}
