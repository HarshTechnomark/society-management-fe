'use client';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { ErrorState } from '@/components/common/ErrorState';
import { Tabs } from '@/components/residents/common';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { ApiError } from '@/lib/apiClient';
import { amenitiesAdminService } from '@/services/amenitiesAdmin.service';
import type { Amenity } from '@/types/amenities';
import {
  DETAILS_FIELDS,
  SLOTS_FIELDS,
  catalogueBody,
  catalogueErrors,
  emptyForm,
  formFromAmenity,
  patchOf,
  rulesBody,
  rulesErrors,
  serverFieldKey,
  type AmenityForm,
} from './amenityForm';
import { BlackoutsPanel } from './BlackoutsPanel';
import { DetailsTab, RulesTab, SlotsTab, type Errors } from './EditorTabs';
import { amenityError, isPlanError, isStale, plainError } from './format';

type TabKey = 'details' | 'slots' | 'rules' | 'blackouts';
const STALE_TEXT = 'Someone else changed this amenity. Reload';

const DETAIL_KEYS = new Set<string>(DETAILS_FIELDS);
/** Which tab shows a field's error (the first tab with an error opens on a failed create). */
function tabOf(key: string): TabKey {
  if (DETAIL_KEYS.has(key)) return 'details';
  if (
    key.startsWith('openingHours') ||
    key.startsWith('fixedSlots') ||
    (SLOTS_FIELDS as readonly string[]).includes(key)
  )
    return 'slots';
  return 'rules';
}

function serverErrors(e: unknown): Errors {
  if (!(e instanceof ApiError) || !e.errors) return {};
  return Object.fromEntries(e.errors.filter(x => x.field).map(x => [serverFieldKey(x.field), x.message]));
}

/**
 * Amenity editor (spec 11.2): drawer 640 px, full screen on a phone. Four tabs; on an existing amenity each tab saves
 * on its own with its version (Details and Slots: the amenity `version` through PATCH; Rules: the rules `version` through
 * PUT). A new amenity is created in one POST with its rules. Deactivate / Activate and Delete sit in the overflow menu.
 */
export function AmenityEditor({
  id,
  canEdit,
  canDelete,
  onClose,
  onChanged,
}: {
  /** null: a new amenity. */
  id: number | null;
  canEdit: boolean;
  canDelete: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const blackoutsOn = useFeature('amenities.blackout_maintenance');
  const [currentId, setCurrentId] = useState<number | null>(id);
  const load = useLoad(
    () => (currentId ? amenitiesAdminService.get(currentId) : Promise.resolve(null)),
    `amenity-${currentId}`,
  );
  const [amenity, setAmenity] = useState<Amenity | null>(null);
  const [f, setF] = useState<AmenityForm>(emptyForm);
  const [tab, setTab] = useState<TabKey>('details');
  const [errors, setErrors] = useState<Errors>({});
  const [problem, setProblem] = useState<{ text: string; stale: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState<'deactivate' | 'activate' | 'delete' | null>(null);
  const isNew = currentId === null;
  const editable = isNew || canEdit;

  // The loaded amenity becomes the form once per load (adjusting state while rendering, not in an effect).
  const [seen, setSeen] = useState<Amenity | null>(null);
  if (load.data && load.data !== seen) {
    setSeen(load.data);
    setAmenity(load.data);
    setF(formFromAmenity(load.data));
    setErrors({});
    setProblem(null);
  }

  const set = (p: Partial<AmenityForm>) => setF(prev => ({ ...prev, ...p }));

  const fail = (e: unknown) => {
    const fe = serverErrors(e);
    setErrors(fe);
    setProblem({ text: isStale(e) ? STALE_TEXT : amenityError(e), stale: isStale(e) });
    return fe;
  };

  const create = async () => {
    const e = { ...catalogueErrors(f), ...rulesErrors(f) };
    setErrors(e);
    setProblem(null);
    const keys = Object.keys(e);
    if (keys.length) {
      setTab(tabOf(keys[0]));
      setProblem({ text: 'Check the highlighted fields.', stale: false });
      return;
    }
    setSaving(true);
    try {
      const created = await amenitiesAdminService.create({ ...catalogueBody(f), rules: rulesBody(f) });
      toast.show('Amenity added');
      onChanged();
      setCurrentId(created.id);
      setAmenity(created);
      setF(formFromAmenity(created));
    } catch (err) {
      const fe = fail(err);
      const first = Object.keys(fe)[0];
      if (first) setTab(tabOf(first));
    } finally {
      setSaving(false);
    }
  };

  const saveCatalogue = async (which: 'details' | 'slots') => {
    if (!amenity) return;
    const all = catalogueErrors(f);
    const e = Object.fromEntries(Object.entries(all).filter(([k]) => tabOf(k) === which));
    setErrors(e);
    setProblem(null);
    if (Object.keys(e).length) {
      setProblem({ text: 'Check the highlighted fields.', stale: false });
      return;
    }
    setSaving(true);
    try {
      const fields = which === 'details' ? DETAILS_FIELDS : SLOTS_FIELDS;
      const saved = await amenitiesAdminService.update(amenity.id, {
        ...patchOf(f, fields),
        version: amenity.version,
      });
      const next = { ...saved, rules: saved.rules ?? amenity.rules };
      setAmenity(next);
      setF(prev => ({ ...formFromAmenity(next), ...pickRules(prev) }));
      const n = saved.affectedFutureBookings ?? 0;
      toast.show(
        n > 0
          ? `Saved. ${n} future booking${n === 1 ? ' no longer fits' : 's no longer fit'} the new settings; they are kept.`
          : 'Saved',
      );
      onChanged();
    } catch (err) {
      fail(err);
    } finally {
      setSaving(false);
    }
  };

  const saveRules = async () => {
    if (!amenity?.rules) return;
    const e = rulesErrors(f);
    setErrors(e);
    setProblem(null);
    if (Object.keys(e).length) {
      setProblem({ text: 'Check the highlighted fields.', stale: false });
      return;
    }
    setSaving(true);
    try {
      const rules = await amenitiesAdminService.putRules(amenity.id, {
        ...rulesBody(f),
        version: amenity.rules.version,
      });
      const next = { ...amenity, rules };
      setAmenity(next);
      toast.show('Rules saved');
      onChanged();
    } catch (err) {
      fail(err);
    } finally {
      setSaving(false);
    }
  };

  const reload = () => {
    setProblem(null);
    load.reload();
  };

  const title = isNew ? 'Add amenity' : (amenity?.name ?? 'Amenity');
  const tabs: { key: TabKey; label: string }[] = [
    { key: 'details', label: 'Details' },
    { key: 'slots', label: 'Slots and hours' },
    { key: 'rules', label: 'Rules and pricing' },
    ...(isNew ? [] : [{ key: 'blackouts' as const, label: 'Blackouts' }]),
  ];

  const footer =
    tab === 'blackouts' || !editable || (!isNew && !amenity) ? undefined : (
      <>
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
        {isNew ? (
          <Button loading={saving} onClick={() => void create()}>
            Add amenity
          </Button>
        ) : (
          <Button
            loading={saving}
            onClick={() =>
              void (tab === 'rules' ? saveRules() : saveCatalogue(tab === 'slots' ? 'slots' : 'details'))
            }
          >
            {tab === 'rules' ? 'Save rules' : tab === 'slots' ? 'Save slots and hours' : 'Save details'}
          </Button>
        )}
      </>
    );

  return (
    <Drawer open onClose={onClose} title={title} size={640} footer={footer}>
      {!isNew && load.error != null ? (
        isPlanError(load.error) ? (
          <PlanLocked title="Amenities" />
        ) : (
          <ErrorState
            error={plainError(load.error)}
            action={
              <Button size="sm" onClick={load.reload}>
                Try again
              </Button>
            }
            notFoundAction={
              <Button size="sm" onClick={onClose}>
                Close
              </Button>
            }
          />
        )
      ) : !isNew && !amenity ? (
        <div aria-busy="true" aria-label="Loading">
          {[0, 1, 2, 3].map(i => (
            <div key={i} className="skeleton mb-3 h-12 w-full" />
          ))}
        </div>
      ) : (
        <>
          {!isNew && amenity && (
            <div className="relative mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[13px] text-muted">
                {amenity.status === 'ACTIVE'
                  ? 'Active'
                  : `Inactive${amenity.inactiveReason ? `: ${amenity.inactiveReason}` : ''}`}
                {amenity.location?.pathLabel ? ` · ${amenity.location.pathLabel}` : ''}
              </p>
              {(canEdit || canDelete) && (
                <div className="relative">
                  <Button
                    size="sm"
                    variant="glass"
                    aria-haspopup="menu"
                    aria-expanded={menu}
                    onClick={() => setMenu(m => !m)}
                  >
                    More
                  </Button>
                  {menu && (
                    <div role="menu" className="glass absolute right-0 z-10 mt-1 flex w-44 flex-col p-1">
                      {canEdit && (
                        <button
                          type="button"
                          role="menuitem"
                          className="rounded-xl px-3 py-2 text-left text-[14px] hover:bg-black/5"
                          onClick={() => {
                            setMenu(false);
                            setConfirm(amenity.status === 'ACTIVE' ? 'deactivate' : 'activate');
                          }}
                        >
                          {amenity.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          role="menuitem"
                          className="rounded-xl px-3 py-2 text-left text-[14px] text-bad hover:bg-black/5"
                          onClick={() => {
                            setMenu(false);
                            setConfirm('delete');
                          }}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          <Tabs
            label="Amenity editor"
            tabs={tabs}
            value={tab}
            onChange={k => {
              setTab(k);
              setProblem(null);
            }}
          />
          {problem && (
            <Alert tone="bad">
              <span>{problem.text}</span>
              {problem.stale && (
                <Button size="xs" variant="glass" className="ml-2" onClick={reload}>
                  Reload
                </Button>
              )}
            </Alert>
          )}
          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
            {tab === 'details' && (
              <DetailsTab
                f={f}
                set={set}
                errors={errors}
                disabled={!editable}
                coverPhotoUrl={
                  amenity && f.coverPhotoFileId === amenity.coverPhotoFileId ? amenity.coverPhotoUrl : null
                }
              />
            )}
            {tab === 'slots' && <SlotsTab f={f} set={set} errors={errors} disabled={!editable} />}
            {tab === 'rules' && <RulesTab f={f} set={set} errors={errors} disabled={!editable} />}
            {tab === 'blackouts' &&
              amenity &&
              (blackoutsOn ? (
                <BlackoutsPanel
                  amenityId={amenity.id}
                  canEdit={canEdit}
                  amenities={[{ id: amenity.id, name: amenity.name }]}
                />
              ) : (
                <PlanLocked title="Blackouts" />
              ))}
          </div>
        </>
      )}

      <ConfirmReason
        open={confirm === 'deactivate'}
        title="Deactivate amenity"
        description="Residents can no longer book it. Existing bookings stay; add a blackout to cancel them."
        confirmLabel="Deactivate"
        maxLength={300}
        onCancel={() => setConfirm(null)}
        onConfirm={async reason => {
          if (!amenity) return;
          try {
            const r = await amenitiesAdminService.setStatus(amenity.id, {
              status: 'INACTIVE',
              reason,
              version: amenity.version,
            });
            setConfirm(null);
            const n = r.activeFutureBookings ?? 0;
            toast.show(
              n ? `Deactivated. ${n} future booking${n === 1 ? '' : 's'} still active.` : 'Deactivated',
            );
            onChanged();
            load.reload();
          } catch (e) {
            toast.show(isStale(e) ? STALE_TEXT : amenityError(e), 'error');
          }
        }}
      />
      <Modal
        open={confirm === 'activate' || confirm === 'delete'}
        onClose={() => setConfirm(null)}
        title={confirm === 'delete' ? 'Delete amenity' : 'Activate amenity'}
        description={
          confirm === 'delete'
            ? 'Only an amenity that never had a booking can be deleted.'
            : 'Residents can book it again.'
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              variant={confirm === 'delete' ? 'danger' : 'primary'}
              onClick={async () => {
                if (!amenity) return;
                try {
                  if (confirm === 'delete') {
                    await amenitiesAdminService.remove(amenity.id, amenity.version);
                    toast.show('Amenity deleted');
                    setConfirm(null);
                    onChanged();
                    onClose();
                  } else {
                    await amenitiesAdminService.setStatus(amenity.id, {
                      status: 'ACTIVE',
                      version: amenity.version,
                    });
                    toast.show('Activated');
                    setConfirm(null);
                    onChanged();
                    load.reload();
                  }
                } catch (e) {
                  toast.show(isStale(e) ? STALE_TEXT : amenityError(e), 'error');
                }
              }}
            >
              {confirm === 'delete' ? 'Delete' : 'Activate'}
            </Button>
          </>
        }
      >
        <p className="text-[14px]">{amenity?.name}</p>
      </Modal>
    </Drawer>
  );
}

/** Rules fields of the form survive a catalogue save (they have their own version and save). */
function pickRules(f: AmenityForm): Partial<AmenityForm> {
  const {
    eligibleRelations,
    ownerOfRentedUnitCanBook,
    minNoticeMinutes,
    maxAdvanceDays,
    maxBookingsPerUnitPerWeek,
    maxBookingsPerUnitPerMonth,
    maxActiveBookingsPerUnit,
    maxHeadcountPerBooking,
    closedOnHolidays,
    pricingModel,
    memberRate,
    guestBookingAllowed,
    guestRate,
    weekendSurchargePct,
    paymentMode,
    deposit,
    requiresApproval,
    checkInRequired,
    waitlistEnabled,
    tiers,
    cancelCutoffMinutes,
    duesBlockExempt,
    termsText,
  } = f;
  return {
    eligibleRelations,
    ownerOfRentedUnitCanBook,
    minNoticeMinutes,
    maxAdvanceDays,
    maxBookingsPerUnitPerWeek,
    maxBookingsPerUnitPerMonth,
    maxActiveBookingsPerUnit,
    maxHeadcountPerBooking,
    closedOnHolidays,
    pricingModel,
    memberRate,
    guestBookingAllowed,
    guestRate,
    weekendSurchargePct,
    paymentMode,
    deposit,
    requiresApproval,
    checkInRequired,
    waitlistEnabled,
    tiers,
    cancelCutoffMinutes,
    duesBlockExempt,
    termsText,
  };
}
