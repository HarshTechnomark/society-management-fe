'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { shortDate } from '@/lib/money';
import { meDomesticHelpService as svc } from '@/services/staff.me';
import type { MyHelpDetail } from '@/types/staff';
import {
  LINK_STATUS_CHIP,
  TODAY_CHIP,
  isStale,
  maskLabel,
  plainStaffError,
  slotLabel,
  staffError,
} from '../format';
import { useMyHelpDetail } from '../hooks';
import { AlertSwitches, DaysAndSlots, HelpFace } from './ScheduleFields';
import {
  DAILY_HELP_PATH,
  scheduleBody,
  scheduleErrors,
  scheduleFormOf,
  todayText,
  useMyHelpCaps,
  type MyHelpCaps,
  type ScheduleErrors,
  type ScheduleForm,
} from './daily';
import { AbsencesSection, CardSection, PoliceSection, ReviewSection, VisitsSection } from './helpDetailParts';

const OPEN = (l: MyHelpDetail) => l.status === 'ACTIVE' || l.status === 'PENDING_APPROVAL';

/**
 * Spec 11.2 Help detail (8.19, 8.22): schedule and switches, 30-day visit calendar, absences, passcode and QR card,
 * rating and review, police verification and upload; Edit, Mark away, Rate, Remove. Family members (view only) see
 * it without the actions; Premium parts are hidden on lower plans.
 */
export function HelpDetailScreen({ linkId }: { linkId: number }) {
  const load = useMyHelpDetail(linkId);
  const caps = useMyHelpCaps();
  const link = load.data;
  return (
    <Page>
      <nav className="mb-3">
        <Link href={DAILY_HELP_PATH} className="text-[13.5px] font-semibold text-navy underline">
          ← Daily help
        </Link>
      </nav>
      {load.loading && !link ? (
        <div className="skeleton h-72 w-full" />
      ) : load.error || !link ? (
        <ErrorState
          error={plainStaffError(load.error)}
          action={<Button onClick={load.reload}>Retry</Button>}
          notFoundAction={
            <Link href={DAILY_HELP_PATH} className={buttonClasses('glass', 'sm')}>
              Back to Daily help
            </Link>
          }
        />
      ) : (
        <Detail link={link} caps={caps} reload={load.reload} />
      )}
    </Page>
  );
}

function Detail({ link, caps, reload }: { link: MyHelpDetail; caps: MyHelpCaps; reload: () => void }) {
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const today = link.status === 'ACTIVE' ? todayText(link.today) : null;
  const [sLabel, sTone] = LINK_STATUS_CHIP[link.status] ?? [link.status, 'neutral'];
  const s = link.schedule;
  const active = link.status === 'ACTIVE';
  return (
    <>
      <PageHead
        title={link.help.name}
        sub={`Works for flat ${link.unitLabel}`}
        actions={
          <>
            {caps.edit && OPEN(link) && (
              <Button variant="glass" size="sm" onClick={() => setEditing(true)}>
                Edit
              </Button>
            )}
            {caps.remove && OPEN(link) && (
              <Button variant="danger-soft" size="sm" onClick={() => setRemoving(true)}>
                Remove
              </Button>
            )}
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <HelpFace
            name={link.help.name}
            helpType={link.help.helpType}
            verificationStatus={link.help.verificationStatus}
            rating={caps.ratings ? { avg: link.help.ratingAvg, count: link.help.ratingCount } : null}
          >
            <Chip tone={sTone}>{sLabel}</Chip>
            {today && <Chip tone={TODAY_CHIP[today.state][1]}>{today.text}</Chip>}
          </HelpFace>
          {link.help.mobile && (
            <p className="mt-2 text-[14px]">
              Mobile:{' '}
              <a href={`tel:${link.help.mobile}`} className="font-semibold text-navy underline">
                {link.help.mobile}
              </a>
            </p>
          )}
          {link.status === 'PENDING_APPROVAL' && (
            <p className="mt-2 text-[13px] text-muted">
              The society office has to approve her before the gate lets her in.
            </p>
          )}
          {link.status === 'ENDED' && (
            <p className="mt-2 text-[13px] text-muted">
              Removed{link.endDate ? ` on ${shortDate(link.endDate)}` : ''}.
            </p>
          )}
        </Card>
        <Card title="Schedule and alerts">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[14px]">
            <dt className="text-muted">Days</dt>
            <dd>{maskLabel(s.workDaysMask)}</dd>
            <dt className="text-muted">Times</dt>
            <dd>
              {[slotLabel(s.slot1From, s.slot1To), slotLabel(s.slot2From, s.slot2To)]
                .filter(Boolean)
                .join(', ')}
            </dd>
            <dt className="text-muted">Entry alert</dt>
            <dd>{link.notifyOnEntry ? 'On' : 'Off'}</dd>
            <dt className="text-muted">Exit alert</dt>
            <dd>{link.notifyOnExit ? 'On' : 'Off'}</dd>
            {caps.absenceAlert && (
              <>
                <dt className="text-muted">Not-come alert</dt>
                <dd>
                  {link.absenceAlert
                    ? `On${link.absenceGraceMinutes ? `, after ${link.absenceGraceMinutes} minutes` : ''}`
                    : 'Off'}
                </dd>
              </>
            )}
            {link.startDate && (
              <>
                <dt className="text-muted">Since</dt>
                <dd>{shortDate(link.startDate)}</dd>
              </>
            )}
          </dl>
        </Card>
        {caps.visits && (link.status === 'ACTIVE' || link.status === 'ENDED') && (
          <VisitsSection link={link} />
        )}
        {caps.absencesRead && active && (
          <AbsencesSection link={link} canAdd={caps.absences} onChanged={reload} />
        )}
        {caps.card && active && <CardSection link={link} />}
        {caps.ratings && <ReviewSection link={link} canReview={caps.review} onChanged={reload} />}
        <PoliceSection link={link} canUpload={caps.police && active} onChanged={reload} />
      </div>
      {editing && (
        <EditLink
          link={link}
          withAlert={caps.absenceAlert}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            reload();
          }}
        />
      )}
      {removing && <RemoveLink link={link} onClose={() => setRemoving(false)} onStale={reload} />}
    </>
  );
}

/** PATCH /me/domestic-help/links/:linkId (8.22): days, slots and switches with the link `version`. */
function EditLink({
  link,
  withAlert,
  onClose,
  onSaved,
}: {
  link: MyHelpDetail;
  withAlert: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState<ScheduleForm>(() => scheduleFormOf(link));
  const [errors, setErrors] = useState<ScheduleErrors>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const e = scheduleErrors(form);
    if (!withAlert) delete e.grace;
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    setError(null);
    try {
      await svc.update(link.linkId, { ...scheduleBody(form, withAlert), version: link.version });
      toast.show('Schedule saved');
      onSaved();
    } catch (x) {
      setError(staffError(x));
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Edit ${link.help.name}'s schedule`}
      description={`For flat ${link.unitLabel} only.`}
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
      <div className="flex flex-col gap-4">
        <DaysAndSlots form={form} errors={errors} onChange={setForm} />
        <AlertSwitches form={form} errors={errors} withAlert={withAlert} onChange={setForm} />
        {error && (
          <p role="alert" className="text-[13.5px] font-medium text-bad">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

/** POST /me/domestic-help/links/:linkId/end `{ version }` (8.22): she stops working for this flat only. */
function RemoveLink({
  link,
  onClose,
  onStale,
}: {
  link: MyHelpDetail;
  onClose: () => void;
  onStale: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await svc.end(link.linkId, { version: link.version });
      toast.show(`${link.help.name} removed from ${link.unitLabel}`);
      router.push(DAILY_HELP_PATH);
    } catch (x) {
      setError(staffError(x));
      setBusy(false);
      if (isStale(x)) onStale();
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Remove ${link.help.name}?`}
      description={`She will no longer be let in for flat ${link.unitLabel}. Other flats she works for are not changed.`}
      footer={
        <>
          <Button variant="glass" onClick={onClose}>
            Keep
          </Button>
          <Button variant="danger" loading={busy} onClick={() => void remove()}>
            Remove help
          </Button>
        </>
      }
    >
      {error && (
        <p role="alert" className="text-[13.5px] font-medium text-bad">
          {error}
        </p>
      )}
    </Modal>
  );
}
