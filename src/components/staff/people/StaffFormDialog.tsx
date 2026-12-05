'use client';
import { useState } from 'react';
import { FileField, useUploadsPending } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { ApiError } from '@/lib/apiClient';
import { staffService } from '@/services/staff.people';
import { GENDERS, STAFF_CATEGORIES, type StaffFull } from '@/types/staff';
import { CATEGORY_LABEL, WEEKDAY_SHORT, clashId, fieldErrorsOf, staffError } from '../format';
import { useStaffCaps } from '../hooks';
import {
  emptyStaffForm,
  staffBody,
  staffFormErrors,
  staffFormOf,
  staffPatch,
  type StaffForm,
} from './staffForm';

const GENDER_LABEL = { MALE: 'Male', FEMALE: 'Female', OTHER: 'Other', UNDISCLOSED: 'Prefer not to say' };

/**
 * Add staff (8.3, Idem) or Edit staff (8.4 PATCH with `version`). A mobile clash (`409 STAFF_MOBILE_EXISTS`) offers
 * to open the existing record (`errors[0].staffId`).
 */
export function StaffFormDialog({
  staff,
  onClose,
  onDone,
  onOpenOther,
}: {
  /** Editing this record; absent = Add staff. */
  staff?: StaffFull;
  onClose: () => void;
  onDone: (s: StaffFull) => void;
  /** Open another staff record (the mobile clash link). */
  onOpenOther?: (id: number) => void;
}) {
  const caps = useStaffCaps();
  const toast = useToast();
  const editing = !!staff;
  const [initial] = useState<StaffForm>(() => (staff ? staffFormOf(staff) : emptyStaffForm()));
  const [f, setF] = useState<StaffForm>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [clash, setClash] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const uploads = useUploadsPending();
  const set = (p: Partial<StaffForm>) => setF(prev => ({ ...prev, ...p }));
  const agencyAllowed = caps.staff.agency || staff?.employerType === 'AGENCY';

  const submit = async () => {
    setError(null);
    setClash(null);
    const e = staffFormErrors(f, { editing });
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const saved = staff
        ? await staffService.update(staff.id, staffPatch(initial, f, staff.version))
        : await staffService.create(staffBody(f));
      toast.show(editing ? `${saved.name} saved.` : `${saved.name} added.`);
      onDone(saved);
    } catch (x) {
      setErrors(fieldErrorsOf(x));
      setError(staffError(x));
      if (x instanceof ApiError && x.code === 'STAFF_MOBILE_EXISTS') setClash(clashId(x));
    } finally {
      setBusy(false);
    }
  };

  const toggleOff = (d: number) =>
    set({ weeklyOff: f.weeklyOff.includes(d) ? f.weeklyOff.filter(x => x !== d) : [...f.weeklyOff, d] });

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={editing ? `Edit ${staff.name}` : 'Add staff'}
      description={
        editing
          ? 'Changing the default shift does not change shifts already on the roster.'
          : 'A passcode and QR card are created for the gate.'
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} disabled={uploads.uploading} onClick={() => void submit()}>
            {uploads.uploading ? 'Uploading...' : editing ? 'Save' : 'Add staff'}
          </Button>
        </>
      }
    >
      {error && (
        <div className="mb-3">
          <Alert tone="bad">
            {error}{' '}
            {clash && onOpenOther && (
              <Button size="xs" variant="glass" onClick={() => onOpenOther(clash)}>
                Open that staff member
              </Button>
            )}
          </Alert>
        </div>
      )}
      <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
        <Input
          label="Name"
          required
          value={f.name}
          maxLength={120}
          error={errors.name}
          onChange={e => set({ name: e.target.value })}
        />
        <Input
          label="Mobile"
          required
          inputMode="tel"
          value={f.mobile}
          maxLength={16}
          error={errors.mobile}
          hint={editing ? 'Shown masked; type a new number to change it.' : undefined}
          onChange={e => set({ mobile: e.target.value })}
        />
        <Select
          label="Category"
          required
          value={f.category}
          error={errors.category}
          onChange={e => set({ category: e.target.value as StaffForm['category'] })}
          options={[
            { value: '', label: 'Pick a category' },
            ...STAFF_CATEGORIES.map(c => ({ value: c, label: CATEGORY_LABEL[c] })),
          ]}
        />
        <Input
          label="Designation (optional)"
          value={f.designation}
          maxLength={60}
          placeholder="Head housekeeper"
          error={errors.designation}
          onChange={e => set({ designation: e.target.value })}
        />
        <Input
          label="Employee code (optional)"
          value={f.employeeCode}
          maxLength={20}
          error={errors.employeeCode}
          onChange={e => set({ employeeCode: e.target.value })}
        />
        <Input
          label="Joining date"
          required
          type="date"
          value={f.joiningDate}
          error={errors.joiningDate}
          onChange={e => set({ joiningDate: e.target.value })}
        />
        <Select
          label="Gender (optional)"
          value={f.gender}
          onChange={e => set({ gender: e.target.value as StaffForm['gender'] })}
          options={[
            { value: '', label: 'Not given' },
            ...GENDERS.map(g => ({ value: g, label: GENDER_LABEL[g] })),
          ]}
        />
        <Input
          label="Date of birth (optional)"
          type="date"
          value={f.dateOfBirth}
          error={errors.dateOfBirth}
          onChange={e => set({ dateOfBirth: e.target.value })}
        />
      </div>

      <h3 className="mb-2 mt-1 text-[14px] font-bold">Employer</h3>
      <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
        <Select
          label="Employer"
          value={f.employerType}
          onChange={e => set({ employerType: e.target.value as StaffForm['employerType'] })}
          options={[
            { value: 'SOCIETY', label: 'Society' },
            ...(agencyAllowed ? [{ value: 'AGENCY', label: 'Agency' }] : []),
          ]}
          hint={agencyAllowed ? undefined : 'Agency staff need a higher plan.'}
        />
        {f.employerType === 'AGENCY' && (
          <>
            <Input
              label="Agency (vendor id)"
              required
              inputMode="numeric"
              value={f.vendorId}
              error={errors.vendorId}
              onChange={e => set({ vendorId: e.target.value })}
            />
            <Input
              label="Agency's own id (optional)"
              value={f.agencyStaffRef}
              maxLength={40}
              error={errors.agencyStaffRef}
              onChange={e => set({ agencyStaffRef: e.target.value })}
            />
          </>
        )}
      </div>

      <h3 className="mb-2 mt-1 text-[14px] font-bold">Default shift and weekly off</h3>
      <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-3">
        <Input
          label="Shift name"
          value={f.defaultShiftName}
          maxLength={40}
          placeholder="General"
          error={errors.defaultShiftName}
          onChange={e => set({ defaultShiftName: e.target.value })}
        />
        <Input
          label="Starts"
          type="time"
          value={f.defaultShiftStart}
          onChange={e => set({ defaultShiftStart: e.target.value })}
        />
        <Input
          label="Ends"
          type="time"
          value={f.defaultShiftEnd}
          error={errors.defaultShiftEnd}
          hint="An end before the start means the next day."
          onChange={e => set({ defaultShiftEnd: e.target.value })}
        />
      </div>
      <fieldset className="mb-4">
        <legend className="mb-1.5 text-[13px] font-semibold">Weekly off</legend>
        <div className="flex flex-wrap gap-1.5">
          {WEEKDAY_SHORT.map((d, i) => (
            <label
              key={d}
              className="flex items-center gap-1.5 rounded-full bg-white/60 px-3 py-1.5 text-[13px] font-semibold"
            >
              <input type="checkbox" checked={f.weeklyOff.includes(i)} onChange={() => toggleOff(i)} />
              {d}
            </label>
          ))}
        </div>
      </fieldset>

      <h3 className="mb-2 mt-1 text-[14px] font-bold">Other details</h3>
      <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
        <Input
          label="Emergency contact name"
          value={f.emergencyContactName}
          maxLength={120}
          error={errors.emergencyContactName}
          onChange={e => set({ emergencyContactName: e.target.value })}
        />
        <Input
          label="Emergency contact mobile"
          inputMode="tel"
          value={f.emergencyContactMobile}
          maxLength={16}
          error={errors.emergencyContactMobile}
          onChange={e => set({ emergencyContactMobile: e.target.value })}
        />
      </div>
      <Textarea
        label="Address (optional)"
        value={f.address}
        maxLength={300}
        error={errors.address}
        onChange={e => set({ address: e.target.value })}
      />
      <Textarea
        label="Notes (only admins see these)"
        value={f.notes}
        maxLength={500}
        error={errors.notes}
        onChange={e => set({ notes: e.target.value })}
      />
      {!editing && (
        <FileField
          label="Photo (optional)"
          purpose="USER_PHOTO"
          camera
          onChange={id => set({ photoFileId: id })}
          onBusyChange={uploads.track}
        />
      )}
    </Modal>
  );
}
