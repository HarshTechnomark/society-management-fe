'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { FileField, useUploadsPending } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useLoad } from '@/hooks/useLoad';
import { ApiError } from '@/lib/apiClient';
import { residentsService } from '@/services/residents.service';
import { meDomesticHelpService as svc } from '@/services/staff.me';
import { HELP_TYPES, type HelpLookup, type HelpType, type MyHelpAdded } from '@/types/staff';
import { HELP_TYPE_LABEL, staffError } from '../format';
import { AlertSwitches, DaysAndSlots, HelpFace } from './ScheduleFields';
import {
  DAILY_HELP_PATH,
  DEFAULT_SCHEDULE,
  helpPath,
  normaliseMobile,
  scheduleBody,
  scheduleErrors,
  useMyHelpCaps,
  type ScheduleErrors,
  type ScheduleForm,
} from './daily';

/** Who is being added: an existing help from the lookup, or a new one. */
type Who =
  | { kind: 'existing'; lookup: Extract<HelpLookup, { found: true }> }
  | { kind: 'new'; name: string; mobile: string | null; helpType: HelpType; photoFileId: number | null };

const STEPS = ['Who', 'Days and times', 'Alerts'] as const;

/** Spec 11.2 Add help (8.20, 8.21): 1 mobile lookup or new help, 2 days and slots, 3 switches; pending approval message. */
export function AddHelpScreen() {
  const caps = useMyHelpCaps();
  return (
    <Page>
      <PageHead title="Add help" sub="Find her by mobile number, or add her as new help." />
      {caps.add ? (
        <Inner withAlert={caps.absenceAlert} />
      ) : (
        <Alert tone="info">You cannot add help right now. Ask the flat owner or the society office.</Alert>
      )}
    </Page>
  );
}

function Inner({ withAlert }: { withAlert: boolean }) {
  const params = useSearchParams();
  const units = useLoad(() => residentsService.household().then(h => h.units), 'staff-me-units');
  const [done, setDone] = useState<MyHelpAdded | null>(null);
  if (units.loading) return <div className="skeleton h-64 w-full" />;
  if (units.error)
    return <ErrorState error={units.error} action={<Button onClick={units.reload}>Retry</Button>} />;
  if (!units.data?.length) return <Alert tone="info">Your flat is not linked to your account yet.</Alert>;
  if (done) return <Added link={done} onAnother={() => setDone(null)} />;
  return (
    <AddFlow
      units={units.data.map(u => ({ unitId: u.unitId, unitLabel: u.unitLabel }))}
      initialUnit={params?.get('unitId') ?? ''}
      withAlert={withAlert}
      onDone={setDone}
    />
  );
}

function Added({ link, onAnother }: { link: MyHelpAdded; onAnother: () => void }) {
  return (
    <Card>
      <div role="status" className="flex flex-col items-start gap-2">
        <p className="text-[18px] font-bold">
          {link.pendingApproval ? `${link.help.name} is waiting for approval` : `${link.help.name} added`}
        </p>
        <p className="text-[13.5px] text-muted">
          {link.pendingApproval
            ? 'The society office checks new help first. The gate lets her in once she is approved; you will get a notification.'
            : `She can now enter for flat ${link.unitLabel}. Show her the passcode or QR card from her page.`}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Link href={helpPath(link.linkId)} className={buttonClasses('primary', 'sm')}>
            Open her page
          </Link>
          <Button variant="glass" size="sm" onClick={onAnother}>
            Add another
          </Button>
          <Link href={DAILY_HELP_PATH} className={buttonClasses('ghost', 'sm')}>
            Back to Daily help
          </Link>
        </div>
      </div>
    </Card>
  );
}

function AddFlow({
  units,
  initialUnit,
  withAlert,
  onDone,
}: {
  units: { unitId: number; unitLabel: string }[];
  initialUnit: string;
  withAlert: boolean;
  onDone: (l: MyHelpAdded) => void;
}) {
  const [step, setStep] = useState(0);
  const [unitId, setUnitId] = useState(
    units.some(u => String(u.unitId) === initialUnit)
      ? initialUnit
      : units.length === 1
        ? String(units[0]!.unitId)
        : '',
  );
  const [who, setWho] = useState<Who | null>(null);
  const [form, setForm] = useState<ScheduleForm>(DEFAULT_SCHEDULE);
  const [errors, setErrors] = useState<ScheduleErrors>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nextFromSchedule = () => {
    const e = scheduleErrors(form);
    delete e.grace;
    setErrors(e);
    if (!Object.keys(e).length) setStep(2);
  };

  const submit = async () => {
    if (!who) return;
    const e = scheduleErrors(form);
    if (!withAlert) delete e.grace;
    setErrors(e);
    if (Object.keys(e).length) {
      setStep(e.grace ? 2 : 1);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const body = {
        unitId: Number(unitId),
        ...scheduleBody(form, withAlert),
        ...(who.kind === 'existing'
          ? { domesticHelpId: who.lookup.helpId }
          : {
              newHelp: {
                name: who.name,
                helpType: who.helpType,
                ...(who.mobile ? { mobile: who.mobile } : {}),
                ...(who.photoFileId ? { photoFileId: who.photoFileId } : {}),
              },
            }),
      };
      onDone(await svc.add(body));
    } catch (x) {
      if (x instanceof ApiError && x.code === 'SCHEDULE_INVALID') setStep(1);
      setError(staffError(x));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <ol aria-label="Steps" className="mb-4 flex flex-wrap gap-2 text-[13px]">
        {STEPS.map((s, i) => (
          <li
            key={s}
            aria-current={i === step ? 'step' : undefined}
            className={i === step ? 'font-bold text-navy' : 'text-muted'}
          >
            {i + 1}. {s}
          </li>
        ))}
      </ol>
      {step === 0 && (
        <WhoStep
          units={units}
          unitId={unitId}
          onUnit={setUnitId}
          who={who}
          onWho={w => {
            setWho(w);
            setError(null);
          }}
          onNext={() => setStep(1)}
        />
      )}
      {step === 1 && (
        <div className="flex flex-col gap-4">
          <DaysAndSlots form={form} errors={errors} onChange={setForm} />
          <div className="flex gap-2">
            <Button variant="glass" onClick={() => setStep(0)}>
              Back
            </Button>
            <Button onClick={nextFromSchedule}>Next</Button>
          </div>
        </div>
      )}
      {step === 2 && (
        <div className="flex flex-col gap-4">
          <AlertSwitches form={form} errors={errors} withAlert={withAlert} onChange={setForm} />
          {error && (
            <p role="alert" className="text-[13.5px] font-medium text-bad">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <Button variant="glass" onClick={() => setStep(1)}>
              Back
            </Button>
            <Button loading={busy} onClick={() => void submit()}>
              Add help
            </Button>
          </div>
        </div>
      )}
      {step !== 2 && error && (
        <p role="alert" className="mt-3 text-[13.5px] font-medium text-bad">
          {error}
        </p>
      )}
    </Card>
  );
}

const LOOKUP_REASON: Record<'NOT_AVAILABLE' | 'ALREADY_LINKED', string> = {
  NOT_AVAILABLE: 'This help cannot be added right now. Ask the society office.',
  ALREADY_LINKED: 'She already works for your flat.',
};

/** Step 1: the flat, then the mobile lookup (8.20) or the new help form (name, type, optional photo). */
function WhoStep({
  units,
  unitId,
  onUnit,
  who,
  onWho,
  onNext,
}: {
  units: { unitId: number; unitLabel: string }[];
  unitId: string;
  onUnit: (v: string) => void;
  who: Who | null;
  onWho: (w: Who | null) => void;
  onNext: () => void;
}) {
  const [mobile, setMobile] = useState('');
  const [mobileError, setMobileError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<HelpLookup | null>(null);
  const [noMobile, setNoMobile] = useState(false);
  const [name, setName] = useState('');
  const [helpType, setHelpType] = useState<HelpType | ''>('');
  const [photoFileId, setPhotoFileId] = useState<number | null>(null);
  const uploads = useUploadsPending();
  const [formError, setFormError] = useState<string | null>(null);

  const lookup = async (e: FormEvent) => {
    e.preventDefault();
    const m = normaliseMobile(mobile);
    if (!m) {
      setMobileError('Enter her 10-digit mobile number.');
      return;
    }
    setMobileError(null);
    setBusy(true);
    setResult(null);
    onWho(null);
    try {
      const r = await svc.lookup(m);
      setResult(r);
      if (r.found && r.canAdd) onWho({ kind: 'existing', lookup: r });
    } catch (x) {
      setMobileError(staffError(x));
    } finally {
      setBusy(false);
    }
  };

  const showNewForm = noMobile || (result && !result.found);
  const nextNew = () => {
    if (!unitId) return setFormError('Choose your flat.');
    if (name.trim().length < 2) return setFormError('Enter her name.');
    if (!helpType) return setFormError('Choose what she does.');
    setFormError(null);
    onWho({
      kind: 'new',
      name: name.trim(),
      mobile: noMobile ? null : normaliseMobile(mobile),
      helpType,
      photoFileId,
    });
    onNext();
  };

  return (
    <div className="flex flex-col gap-3">
      {units.length > 1 && (
        <Select
          label="Flat"
          value={unitId}
          onChange={e => onUnit(e.target.value)}
          options={[
            { value: '', label: 'Choose your flat' },
            ...units.map(u => ({ value: String(u.unitId), label: u.unitLabel })),
          ]}
        />
      )}
      {!noMobile && (
        <form onSubmit={lookup} aria-label="Find help by mobile" className="flex flex-wrap items-end gap-2">
          <div className="min-w-[220px] flex-1">
            <Input
              label="Her mobile number"
              inputMode="tel"
              autoComplete="off"
              maxLength={14}
              value={mobile}
              error={mobileError}
              onChange={e => {
                setMobile(e.target.value);
                setResult(null);
                onWho(null);
              }}
            />
          </div>
          <Button type="submit" loading={busy} className="mb-4">
            Find
          </Button>
        </form>
      )}
      {result?.found && (
        <div aria-label="Found help" className="rounded-2xl bg-white/60 p-3">
          <HelpFace
            name={result.displayName}
            helpType={result.helpType}
            verificationStatus={result.verificationStatus}
            rating={{ avg: result.ratingAvg, count: result.ratingCount }}
          />
          {!result.canAdd && (
            <Alert tone="warn" className="mt-2">
              {LOOKUP_REASON[result.reason ?? 'NOT_AVAILABLE']}
            </Alert>
          )}
        </div>
      )}
      {result?.found && result.canAdd && (
        <Button
          disabled={!unitId || who?.kind !== 'existing'}
          onClick={() => (unitId ? onNext() : undefined)}
          className="self-start"
        >
          Add {result.displayName}
        </Button>
      )}
      {result && !result.found && (
        <Alert tone="info">No help with this number works in the society yet. Add her as new help.</Alert>
      )}
      {showNewForm && (
        <section aria-label="New help" className="flex flex-col gap-1">
          <Input label="Her name" value={name} maxLength={100} onChange={e => setName(e.target.value)} />
          <Select
            label="What she does"
            value={helpType}
            onChange={e => setHelpType(e.target.value as HelpType)}
            options={[
              { value: '', label: 'Choose' },
              ...HELP_TYPES.map(t => ({ value: t, label: HELP_TYPE_LABEL[t] })),
            ]}
          />
          <FileField
            label="Photo (optional)"
            purpose="USER_PHOTO"
            camera
            onChange={setPhotoFileId}
            onBusyChange={uploads.track}
          />
          {formError && (
            <p role="alert" className="text-[13.5px] font-medium text-bad">
              {formError}
            </p>
          )}
          <Button onClick={nextNew} disabled={uploads.uploading} className="self-start">
            {uploads.uploading ? 'Uploading...' : 'Next'}
          </Button>
        </section>
      )}
      {!noMobile && !result?.found && (
        <button
          type="button"
          className="self-start text-[13px] font-semibold text-navy underline"
          onClick={() => {
            setNoMobile(true);
            setResult(null);
            onWho(null);
          }}
        >
          She has no mobile phone
        </button>
      )}
      {!unitId && units.length > 1 && (
        <p className="text-[12.5px] text-muted">Choose the flat she works for.</p>
      )}
    </div>
  );
}
