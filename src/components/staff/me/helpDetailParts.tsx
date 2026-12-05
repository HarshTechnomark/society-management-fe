'use client';
import { useState } from 'react';
import { QrCode } from '@/components/auth/QrCode';
import { Card } from '@/components/common/PageHead';
import { FileField, useUploadsPending } from '@/components/residents/common';
import { clockIST } from '@/components/amenities/resident/format';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { ApiError } from '@/lib/apiClient';
import { todayIST } from '@/lib/indiaDate';
import { shortDate } from '@/lib/money';
import { meDomesticHelpService as svc } from '@/services/staff.me';
import type { Absence, Credential, MyHelpDetail, VisitLite } from '@/types/staff';
import {
  LEAVE_STATUS_CHIP,
  REVIEW_STATUS_CHIP,
  STAFF_DOC_ACCEPT,
  STAFF_DOC_MAX_BYTES,
  VERIFICATION_CHIP,
  staffError,
} from '../format';
import { absenceRangeError, daysOf, reviewTextError, visitRange } from './daily';

const ErrorLine = ({ text }: { text: string | null }) =>
  text ? (
    <p role="alert" className="text-[13.5px] font-medium text-bad">
      {text}
    </p>
  ) : null;

// ---------------------------------------------------------------- visits (8.22, BR-20-56)

/** IST calendar day of an instant. */
const dayOf = (iso: string) => todayIST(new Date(iso));

/** Visits grouped by the IST day they started on. */
export function visitsByDay(visits: VisitLite[]): Map<string, VisitLite[]> {
  const m = new Map<string, VisitLite[]>();
  for (const v of visits) {
    const d = dayOf(v.inAt);
    m.set(d, [...(m.get(d) ?? []), v]);
  }
  return m;
}

/** 30-day calendar of visits with in and out times (newest first). */
export function VisitsSection({ link }: { link: MyHelpDetail }) {
  const range = visitRange(link);
  const load = useLoad(
    () => (range ? svc.visits(link.linkId, range) : Promise.resolve([])),
    JSON.stringify([link.linkId, range]),
  );
  return (
    <Card
      title="Last 30 days"
      sub="When she came and left. Other flats are never shown."
      className="lg:col-span-2"
    >
      {!range ? (
        <p className="text-[13.5px] text-muted">Visits older than 90 days are not shown.</p>
      ) : load.loading ? (
        <div className="skeleton h-40 w-full" />
      ) : load.error ? (
        <Alert tone="bad">{staffError(load.error)}</Alert>
      ) : (
        <Calendar days={daysOf(range)} byDay={visitsByDay(load.data ?? [])} />
      )}
    </Card>
  );
}

function Calendar({ days, byDay }: { days: string[]; byDay: Map<string, VisitLite[]> }) {
  const any = byDay.size > 0;
  return (
    <>
      {!any && <p className="mb-2 text-[13.5px] text-muted">No visits in these days.</p>}
      <ul aria-label="Visit calendar" className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
        {days.map(d => {
          const vs = byDay.get(d) ?? [];
          const label = new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', {
            timeZone: 'UTC',
            weekday: 'short',
            day: 'numeric',
            month: 'short',
          });
          return (
            <li
              key={d}
              aria-label={label}
              className={`rounded-xl px-2 py-1.5 text-[12.5px] ${vs.length ? 'bg-[#dcefe5]' : 'bg-white/50 text-muted'}`}
            >
              <p className="font-semibold">{label}</p>
              {vs.map((v, i) => (
                <p key={v.id ?? `${d}-${i}`} className="tabular-nums">
                  {clockIST(v.inAt)}–{v.outAt ? clockIST(v.outAt) : 'inside'}
                  {v.missingExit ? ' (exit not marked)' : ''}
                </p>
              ))}
            </li>
          );
        })}
      </ul>
    </>
  );
}

// ---------------------------------------------------------------- absences (8.13, BR-20-37, Premium)

export function AbsencesSection({
  link,
  canAdd,
  onChanged,
}: {
  link: MyHelpDetail;
  canAdd: boolean;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [cancelling, setCancelling] = useState<Absence | null>(null);
  const [error, setError] = useState<string | null>(null);
  const today = todayIST();
  const cancel = async (a: Absence) => {
    setError(null);
    try {
      await svc.cancelAbsence(a.id);
      toast.show('Absence cancelled');
      setCancelling(null);
      onChanged();
    } catch (x) {
      setError(staffError(x));
      setCancelling(null);
    }
  };
  return (
    <Card title="Away days" sub="When she will not come. Alerts stop on these days.">
      {link.absences.length === 0 ? (
        <p className="text-[13.5px] text-muted">No absence ahead.</p>
      ) : (
        <ul aria-label="Absences" className="mb-2 flex flex-col gap-1.5">
          {link.absences.map(a => {
            const [label, tone] = LEAVE_STATUS_CHIP[a.leaveStatus] ?? [a.leaveStatus, 'neutral'];
            return (
              <li
                key={a.id}
                className="flex flex-wrap items-center gap-2 rounded-2xl bg-white/60 px-3 py-2 text-[13.5px]"
              >
                <span className="font-semibold">
                  {a.fromDate === a.toDate
                    ? shortDate(a.fromDate)
                    : `${shortDate(a.fromDate)} to ${shortDate(a.toDate)}`}
                </span>
                <Chip tone={tone}>{label}</Chip>
                {a.reason && <span className="text-muted">{a.reason}</span>}
                {a.reportedByMe && <span className="text-muted">(you told us)</span>}
                {canAdd && a.reportedByMe && a.leaveStatus === 'APPROVED' && a.toDate >= today && (
                  <Button size="xs" variant="ghost" className="ml-auto" onClick={() => setCancelling(a)}>
                    Cancel
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <ErrorLine text={error} />
      {canAdd && (
        <Button size="sm" variant="glass" className="mt-2" onClick={() => setAdding(true)}>
          Mark away
        </Button>
      )}
      {adding && (
        <MarkAway
          link={link}
          onClose={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            onChanged();
          }}
        />
      )}
      {cancelling && (
        <Modal
          open
          onClose={() => setCancelling(null)}
          title="Cancel this absence?"
          description="Alerts start again for these days, and the gate expects her."
          footer={
            <>
              <Button variant="glass" onClick={() => setCancelling(null)}>
                Keep
              </Button>
              <Button variant="danger" onClick={() => void cancel(cancelling)}>
                Cancel absence
              </Button>
            </>
          }
        >
          <span />
        </Modal>
      )}
    </Card>
  );
}

function MarkAway({
  link,
  onClose,
  onDone,
}: {
  link: MyHelpDetail;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const today = todayIST();
  const [fromDate, setFrom] = useState(today);
  const [toDate, setTo] = useState(today);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const e = absenceRangeError(fromDate, toDate, today);
    if (e) return setError(e);
    setBusy(true);
    setError(null);
    try {
      await svc.addAbsence(link.linkId, {
        fromDate,
        toDate,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      });
      toast.show(`${link.help.name} marked away`);
      onDone();
    } catch (x) {
      setError(staffError(x));
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Mark ${link.help.name} away`}
      description="The other flats she works for are told she is away, without your flat's name."
      footer={
        <>
          <Button variant="glass" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-2">
        <Input
          label="From"
          type="date"
          value={fromDate}
          min={today}
          onChange={e => setFrom(e.target.value)}
        />
        <Input label="To" type="date" value={toDate} min={fromDate} onChange={e => setTo(e.target.value)} />
      </div>
      <Input
        label="Reason (optional)"
        value={reason}
        maxLength={300}
        onChange={e => setReason(e.target.value)}
      />
      <ErrorLine text={error} />
    </Modal>
  );
}

// ---------------------------------------------------------------- passcode and QR card (8.7, BR-20-23)

export function CardSection({ link }: { link: MyHelpDetail }) {
  const [cred, setCred] = useState<Credential | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const show = async () => {
    setBusy(true);
    setError(null);
    try {
      setCred(await svc.credential(link.linkId));
    } catch (x) {
      // BR-20-23: 409 INVALID_STATE once the link is no longer ACTIVE (approval pending, removed or rejected).
      setError(
        x instanceof ApiError && x.code === 'INVALID_STATE'
          ? 'The gate card is shown only while this help is active for your flat. Refresh the page.'
          : staffError(x),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Gate card" sub="The guard scans the QR card or types the passcode.">
      {cred ? (
        <div className="flex flex-wrap items-center gap-4">
          <QrCode value={cred.qrPayload} label={`QR card of ${link.help.name}`} />
          <div>
            <p className="text-[13px] text-muted">Passcode</p>
            <p aria-label="Passcode" className="font-mono text-[30px] font-bold tracking-[0.2em]">
              {cred.passcode}
            </p>
            <Button size="xs" variant="ghost" onClick={() => setCred(null)}>
              Hide code
            </Button>
          </div>
        </div>
      ) : (
        <Button size="sm" variant="glass" loading={busy} onClick={() => void show()}>
          Show code
        </Button>
      )}
      <ErrorLine text={error} />
    </Card>
  );
}

// ---------------------------------------------------------------- rating and review (8.22, BR-20-51, Premium)

export function Stars({ value, onChange }: { value: number; onChange?: (n: number) => void }) {
  if (!onChange)
    return (
      <span aria-label={`${value} of 5 stars`} className="text-[16px] text-[#c9a961]">
        {'★'.repeat(value)}
        <span className="text-[rgba(20,35,44,0.2)]">{'★'.repeat(5 - value)}</span>
      </span>
    );
  return (
    <div role="radiogroup" aria-label="Stars" className="flex gap-1">
      {[1, 2, 3, 4, 5].map(n => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n > 1 ? 's' : ''}`}
          onClick={() => onChange(n)}
          className={`text-[28px] leading-none ${n <= value ? 'text-[#c9a961]' : 'text-[rgba(20,35,44,0.2)]'}`}
        >
          ★
        </button>
      ))}
    </div>
  );
}

export function ReviewSection({
  link,
  canReview,
  onChanged,
}: {
  link: MyHelpDetail;
  canReview: boolean;
  onChanged: () => void;
}) {
  const toast = useToast();
  const mine = link.myReview;
  const [editing, setEditing] = useState(false);
  const [stars, setStars] = useState(mine?.ratingStars ?? 0);
  const [text, setText] = useState(mine?.reviewText ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const may = canReview && link.canReview;

  const save = async () => {
    if (stars < 1) return setError('Pick 1 to 5 stars.');
    const e = reviewTextError(text);
    if (e) return setError(e);
    setBusy(true);
    setError(null);
    try {
      const r = await svc.review(link.linkId, { ratingStars: stars, reviewText: text.trim() || null });
      toast.show(
        r.reviewStatus === 'PENDING' ? 'Thanks. Your review is shown after a check.' : 'Thanks for rating',
      );
      setEditing(false);
      onChanged();
    } catch (x) {
      setError(staffError(x));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setError(null);
    try {
      await svc.deleteReview(link.linkId);
      toast.show('Review deleted');
      setDeleting(false);
      onChanged();
    } catch (x) {
      setDeleting(false);
      setError(staffError(x));
    }
  };

  return (
    <Card title="Rating and reviews">
      {mine && !editing && (
        <div className="mb-3 rounded-2xl bg-white/60 p-3">
          <p className="text-[13px] text-muted">Your rating</p>
          <div className="flex flex-wrap items-center gap-2">
            <Stars value={mine.ratingStars} />
            <Chip tone={REVIEW_STATUS_CHIP[mine.reviewStatus][1]}>
              {REVIEW_STATUS_CHIP[mine.reviewStatus][0]}
            </Chip>
          </div>
          {mine.reviewText && <p className="mt-1 text-[13.5px]">{mine.reviewText}</p>}
          {may && (
            <div className="mt-2 flex gap-2">
              <Button size="xs" variant="glass" onClick={() => setEditing(true)}>
                Change
              </Button>
              <Button size="xs" variant="ghost" onClick={() => setDeleting(true)}>
                Delete
              </Button>
            </div>
          )}
        </div>
      )}
      {!mine && !editing && may && (
        <Button size="sm" variant="glass" className="mb-3" onClick={() => setEditing(true)}>
          Rate {link.help.name}
        </Button>
      )}
      {!mine && canReview && !link.canReview && link.status === 'ACTIVE' && (
        <p className="mb-3 text-[13px] text-muted">
          You can rate her after she has worked for you for a while.
        </p>
      )}
      {editing && (
        <div aria-label="Your review" role="group" className="mb-3 flex flex-col gap-2">
          <Stars value={stars} onChange={setStars} />
          <Textarea
            label="Review (optional)"
            value={text}
            maxLength={500}
            hint="No phone numbers, links or email addresses."
            onChange={e => setText(e.target.value)}
          />
          <ErrorLine text={error} />
          <div className="flex gap-2">
            <Button size="sm" variant="glass" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button size="sm" loading={busy} onClick={() => void save()}>
              Save rating
            </Button>
          </div>
        </div>
      )}
      {!editing && <ErrorLine text={error} />}
      {link.reviews.length === 0 ? (
        <p className="text-[13px] text-muted">No published reviews yet.</p>
      ) : (
        <ul aria-label="Published reviews" className="flex flex-col gap-1.5">
          {link.reviews.map((r, i) => (
            <li key={i} className="rounded-2xl bg-white/50 px-3 py-2 text-[13.5px]">
              <Stars value={r.ratingStars} />
              {r.reviewText && <p>{r.reviewText}</p>}
              {r.reviewedAt && <p className="text-[12px] text-muted">{shortDate(r.reviewedAt)}</p>}
            </li>
          ))}
        </ul>
      )}
      {deleting && (
        <Modal
          open
          onClose={() => setDeleting(false)}
          title="Delete your review?"
          footer={
            <>
              <Button variant="glass" onClick={() => setDeleting(false)}>
                Keep
              </Button>
              <Button variant="danger" onClick={() => void remove()}>
                Delete review
              </Button>
            </>
          }
        >
          <span />
        </Modal>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- police verification (8.15 resident upload)

export function PoliceSection({
  link,
  canUpload,
  onChanged,
}: {
  link: MyHelpDetail;
  canUpload: boolean;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const status = link.help.verificationStatus;
  const [label, tone] = VERIFICATION_CHIP[status] ?? [status, 'neutral'];
  const may = canUpload && (status === 'NOT_SUBMITTED' || status === 'REJECTED' || status === 'EXPIRED');
  return (
    <Card title="Police verification">
      <Chip tone={tone}>{label}</Chip>
      {may && (
        <div className="mt-2">
          <Button size="sm" variant="glass" onClick={() => setOpen(true)}>
            Upload
          </Button>
        </div>
      )}
      {open && (
        <PoliceUpload
          link={link}
          onClose={() => setOpen(false)}
          onDone={() => {
            setOpen(false);
            onChanged();
          }}
        />
      )}
    </Card>
  );
}

function PoliceUpload({
  link,
  onClose,
  onDone,
}: {
  link: MyHelpDetail;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const today = todayIST();
  const [fileId, setFileId] = useState<number | null>(null);
  const uploads = useUploadsPending();
  const [submittedOn, setSubmittedOn] = useState(today);
  const [policeStation, setStation] = useState('');
  const [referenceNo, setRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!fileId) return setError('Attach the verification form or receipt.');
    if (!submittedOn || submittedOn > today) return setError('The date cannot be in the future.');
    setBusy(true);
    setError(null);
    try {
      await svc.uploadVerification(link.linkId, {
        submittedOn,
        documentFileId: fileId,
        ...(policeStation.trim() ? { policeStation: policeStation.trim() } : {}),
        ...(referenceNo.trim() ? { referenceNo: referenceNo.trim() } : {}),
      });
      toast.show('Sent to the society office for checking');
      onDone();
    } catch (x) {
      setError(staffError(x));
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Upload police verification"
      description="The society office checks it. Hide the first 8 digits of any Aadhaar number before you upload."
      footer={
        <>
          <Button variant="glass" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} disabled={uploads.uploading} onClick={() => void save()}>
            {uploads.uploading ? 'Uploading...' : 'Upload'}
          </Button>
        </>
      }
    >
      <FileField
        label="Verification form or receipt"
        purpose="STAFF_DOCUMENT"
        camera
        onChange={setFileId}
        onBusyChange={uploads.track}
        accept={STAFF_DOC_ACCEPT}
        maxBytes={STAFF_DOC_MAX_BYTES}
      />
      <Input
        label="Submitted on"
        type="date"
        value={submittedOn}
        max={today}
        onChange={e => setSubmittedOn(e.target.value)}
      />
      <Input
        label="Police station (optional)"
        value={policeStation}
        maxLength={120}
        onChange={e => setStation(e.target.value)}
      />
      <Input
        label="Reference number (optional)"
        value={referenceNo}
        maxLength={60}
        onChange={e => setRef(e.target.value)}
      />
      <ErrorLine text={error} />
    </Modal>
  );
}
