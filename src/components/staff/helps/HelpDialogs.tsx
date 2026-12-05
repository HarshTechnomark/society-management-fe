'use client';
import { useState, type ReactNode } from 'react';
import { FileField, useUploadsPending } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { useFeature } from '@/hooks/useFeature';
import { todayIST } from '@/lib/indiaDate';
import { domesticHelpService as svc } from '@/services/staff.helps';
import {
  GENDERS,
  HELP_TYPES,
  type Gender,
  type HelpDetail,
  type HelpLink,
  type HelpType,
} from '@/types/staff';
import { HELP_TYPE_LABEL, STAFF_FEATURE, clashId, fieldErrorsOf, staffError } from '../format';
import {
  absenceBody,
  absenceErrors,
  emptyHelp,
  emptyLink,
  helpBody,
  helpDraftOf,
  helpErrors,
  helpPatch,
  linkBody,
  linkDraftOf,
  linkErrors,
  type AbsenceDraft,
  type HelpDraft,
  type LinkDraft,
} from './helpForm';
import { LinkFields } from './LinkFields';

const GENDER_LABEL: Record<Gender, string> = {
  MALE: 'Male',
  FEMALE: 'Female',
  OTHER: 'Other',
  UNDISCLOSED: 'Prefer not to say',
};
/** 8.10: at most 15 flats in one go. */
const MAX_LINKS = 15;

/** A modal form: shows the API error in plain words (section 12) and keeps the server's field errors. */
function FormModal({
  title,
  description,
  submitLabel,
  error,
  busy,
  onClose,
  onSubmit,
  children,
  wide,
  uploading,
}: {
  title: string;
  description?: string;
  submitLabel: string;
  error: ReactNode;
  busy: boolean;
  onClose: () => void;
  onSubmit: () => void;
  children: ReactNode;
  wide?: boolean;
  /** A file is still uploading: Save waits for it. */
  uploading?: boolean;
}) {
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      description={description}
      wide={wide}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} disabled={uploading} onClick={onSubmit}>
            {uploading ? 'Uploading...' : submitLabel}
          </Button>
        </>
      }
    >
      {error && (
        <div className="mb-3">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      {children}
    </Modal>
  );
}

/** The person fields shared by Add help and Edit help (8.10 / 8.12). */
function PersonFields({
  d,
  set,
  errors,
  maskedMobile,
  onUploadBusy,
}: {
  d: HelpDraft;
  set: (p: Partial<HelpDraft>) => void;
  errors: Record<string, string>;
  maskedMobile?: string | null;
  onUploadBusy?: (busy: boolean) => void;
}) {
  return (
    <>
      <Input
        label="Name"
        value={d.name}
        maxLength={120}
        required
        onChange={e => set({ name: e.target.value })}
        error={errors.name}
      />
      <div className="grid grid-cols-2 gap-x-3">
        <Select
          label="Type of help"
          value={d.helpType}
          required
          onChange={e => set({ helpType: e.target.value as HelpType | '' })}
          error={errors.helpType}
          options={[
            { value: '', label: 'Pick a type' },
            ...HELP_TYPES.map(t => ({ value: t, label: HELP_TYPE_LABEL[t] })),
          ]}
        />
        <Select
          label="Gender"
          value={d.gender}
          onChange={e => set({ gender: e.target.value as Gender | '' })}
          options={[
            { value: '', label: 'Not given' },
            ...GENDERS.map(g => ({ value: g, label: GENDER_LABEL[g] })),
          ]}
        />
      </div>
      <Input
        label="Mobile (optional)"
        inputMode="tel"
        value={d.mobile}
        maxLength={16}
        placeholder={maskedMobile ?? '98200 11221'}
        hint={maskedMobile ? 'Leave empty to keep the current number.' : undefined}
        onChange={e => set({ mobile: e.target.value })}
        error={errors.mobile}
      />
      <div className="grid grid-cols-2 gap-x-3">
        <Input
          label="Emergency contact name"
          value={d.emergencyContactName}
          maxLength={120}
          onChange={e => set({ emergencyContactName: e.target.value })}
          error={errors.emergencyContactName}
        />
        <Input
          label="Emergency contact mobile"
          inputMode="tel"
          value={d.emergencyContactMobile}
          maxLength={16}
          onChange={e => set({ emergencyContactMobile: e.target.value })}
          error={errors.emergencyContactMobile}
        />
      </div>
      <Textarea
        label="Address"
        value={d.address}
        maxLength={300}
        rows={2}
        onChange={e => set({ address: e.target.value })}
        error={errors.address}
      />
      <FileField
        label="Photo (optional)"
        purpose="USER_PHOTO"
        camera
        onChange={id => set({ photoFileId: id })}
        onBusyChange={onUploadBusy}
      />
    </>
  );
}

/**
 * Add help (8.10, admin): the person, then 0–15 flats with their schedule. With flats she starts ACTIVE, without
 * them INACTIVE. A clash on the mobile (`HELP_MOBILE_EXISTS`) offers to open the existing help instead.
 * Also used by the page head's "Add help" action (FE-A `StaffHead`).
 */
export function AddHelpDialog({
  onClose,
  onDone,
  onOpenExisting,
}: {
  onClose: () => void;
  onDone: (h: HelpDetail) => void;
  onOpenExisting?: (helpId: number) => void;
}) {
  const toast = useToast();
  const linking = useFeature(STAFF_FEATURE.multiFlatLinking);
  const noShowOn = useFeature(STAFF_FEATURE.noShowAlert);
  const [d, setD] = useState<HelpDraft>(emptyHelp);
  const [links, setLinks] = useState<LinkDraft[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [linkErrs, setLinkErrs] = useState<Record<string, string>[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [existing, setExisting] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const uploads = useUploadsPending();
  const set = (p: Partial<HelpDraft>) => setD(prev => ({ ...prev, ...p }));
  const setLink = (i: number, p: Partial<LinkDraft>) =>
    setLinks(prev => prev.map((l, j) => (j === i ? { ...l, ...p } : l)));

  const submit = async () => {
    const e = helpErrors(d);
    const le = links.map(l => linkErrors(l));
    const units = links.map(l => l.unitId).filter(Boolean);
    links.forEach((l, i) => {
      if (l.unitId && units.indexOf(l.unitId) !== i)
        le[i] = { ...le[i], unitId: 'This flat is already listed.' };
    });
    setErrors(e);
    setLinkErrs(le);
    setError(null);
    setExisting(null);
    if (Object.keys(e).length || le.some(x => Object.keys(x).length)) return;
    setBusy(true);
    try {
      const h = await svc.create(helpBody(d, links));
      toast.show(`${h.name} added.`);
      onDone(h);
    } catch (x) {
      setErrors(fieldErrorsOf(x));
      setError(staffError(x));
      setExisting(clashId(x));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormModal
      title="Add help"
      description="A help with flats starts active; without flats she is saved as inactive."
      submitLabel="Add help"
      error={
        error && (
          <>
            {error}
            {existing && onOpenExisting && (
              <>
                {' '}
                <Button size="xs" variant="glass" onClick={() => onOpenExisting(existing)}>
                  Open existing help
                </Button>
              </>
            )}
          </>
        )
      }
      busy={busy}
      onClose={onClose}
      onSubmit={() => void submit()}
      wide
      uploading={uploads.uploading}
    >
      <PersonFields d={d} set={set} errors={errors} onUploadBusy={uploads.track} />
      {linking && (
        <section aria-label="Flats served">
          <h3 className="mb-2 text-[14px] font-bold uppercase tracking-wide text-muted">Flats served</h3>
          {links.map((l, i) => (
            <div key={i} className="mb-3 rounded-2xl border border-[var(--line)] p-3">
              <LinkFields
                value={l}
                onChange={p => setLink(i, p)}
                errors={linkErrs[i] ?? {}}
                withUnit
                noShowOn={noShowOn}
                idPrefix={`Flat ${i + 1} · `}
              />
              <Button
                size="xs"
                variant="ghost"
                onClick={() => {
                  setLinks(prev => prev.filter((_, j) => j !== i));
                  setLinkErrs(prev => prev.filter((_, j) => j !== i));
                }}
              >
                Remove flat {i + 1}
              </Button>
            </div>
          ))}
          {links.length < MAX_LINKS && (
            <Button size="sm" variant="glass" onClick={() => setLinks(prev => [...prev, emptyLink()])}>
              Add a flat
            </Button>
          )}
        </section>
      )}
    </FormModal>
  );
}

/** Edit help (8.12 PATCH): only changed fields are sent. Not for REJECTED help. */
export function EditHelpDialog({
  help,
  onClose,
  onDone,
}: {
  help: HelpDetail;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const [before] = useState(() => helpDraftOf(help));
  const [d, setD] = useState<HelpDraft>(before);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const uploads = useUploadsPending();
  const masked = help.mobile && !before.mobile ? help.mobile : null;
  const submit = async () => {
    const e = helpErrors(d);
    setErrors(e);
    setError(null);
    if (Object.keys(e).length) return;
    const body = helpPatch(before, d, help.version);
    if (Object.keys(body).length === 1) {
      onClose();
      return;
    }
    setBusy(true);
    try {
      await svc.update(help.id, body);
      toast.show('Help updated.');
      onDone();
    } catch (x) {
      setErrors(fieldErrorsOf(x));
      setError(staffError(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <FormModal
      title={`Edit ${help.name}`}
      submitLabel="Save"
      error={error}
      busy={busy}
      onClose={onClose}
      onSubmit={() => void submit()}
      uploading={uploads.uploading}
    >
      <PersonFields
        d={d}
        set={p => setD(prev => ({ ...prev, ...p }))}
        errors={errors}
        maskedMobile={masked}
        onUploadBusy={uploads.track}
      />
    </FormModal>
  );
}

/** Add a flat to a help (8.11 POST, Idem) or change one link's schedule and switches (8.11 PATCH). */
export function LinkDialog({
  helpId,
  helpName,
  link,
  onClose,
  onDone,
}: {
  helpId: number;
  helpName: string;
  /** The link to edit; none = add a flat. */
  link?: HelpLink;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const noShowOn = useFeature(STAFF_FEATURE.noShowAlert);
  const [l, setL] = useState<LinkDraft>(() => (link ? linkDraftOf(link) : emptyLink()));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const e = linkErrors(l, !link);
    setErrors(e);
    setError(null);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      if (link) {
        await svc.updateLink(link.linkId, { ...linkBody(l), version: link.version });
        toast.show(`Schedule for ${link.unitLabel} saved.`);
      } else {
        await svc.addLink(helpId, { ...linkBody(l), unitId: l.unitId! });
        toast.show(`${helpName} now works for ${l.unitLabel}.`);
      }
      onDone();
    } catch (x) {
      setErrors(fieldErrorsOf(x));
      setError(staffError(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <FormModal
      title={link ? `Schedule for ${link.unitLabel}` : `Add a flat for ${helpName}`}
      description={
        link
          ? undefined
          : 'An active or inactive help is linked at once; a help pending approval waits for it.'
      }
      submitLabel={link ? 'Save' : 'Add flat'}
      error={error}
      busy={busy}
      onClose={onClose}
      onSubmit={() => void submit()}
    >
      <LinkFields
        value={l}
        onChange={p => setL(prev => ({ ...prev, ...p }))}
        errors={errors}
        withUnit={!link}
        noShowOn={noShowOn}
      />
    </FormModal>
  );
}

/** Record that a help will be away (8.13, Premium): approved at once; the other flats are told. */
export function AbsenceDialog({
  help,
  onClose,
  onDone,
}: {
  help: { id: number; name: string };
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const today = todayIST();
  const [a, setA] = useState<AbsenceDraft>({ fromDate: today, toDate: today, reason: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<AbsenceDraft>) => setA(prev => ({ ...prev, ...p }));
  const submit = async () => {
    const e = absenceErrors(a, today);
    setErrors(e);
    setError(null);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await svc.addAbsence(help.id, absenceBody(a));
      toast.show(`Absence of ${help.name} recorded.`);
      onDone();
    } catch (x) {
      setErrors(fieldErrorsOf(x));
      setError(staffError(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <FormModal
      title={`${help.name} will be away`}
      description="Up to 30 days, within the next 90. No absence alerts go out for these days and the flats she serves are told."
      submitLabel="Record absence"
      error={error}
      busy={busy}
      onClose={onClose}
      onSubmit={() => void submit()}
    >
      <div className="grid grid-cols-2 gap-x-3">
        <Input
          label="From"
          type="date"
          min={today}
          value={a.fromDate}
          onChange={e => set({ fromDate: e.target.value })}
          error={errors.fromDate}
          required
        />
        <Input
          label="To"
          type="date"
          min={a.fromDate || today}
          value={a.toDate}
          onChange={e => set({ toDate: e.target.value })}
          error={errors.toDate}
          required
        />
      </div>
      <Input
        label="Reason (optional)"
        value={a.reason}
        maxLength={300}
        onChange={e => set({ reason: e.target.value })}
        error={errors.reason}
      />
    </FormModal>
  );
}
