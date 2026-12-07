'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { ApiError } from '@/lib/apiClient';
import { electionsService } from '@/services/governance.elections';
import type { ElectionDetail } from '@/types/governance';
import {
  ELECTION_STAGE_LABEL,
  TIMELINE_KEYS,
  fieldErrorsOf,
  governanceError,
  isPlanError,
  isStale,
  plainGovernanceError,
} from '../format';
import { useElectionDetail, useGovernanceCaps, useGovernanceSettings } from '../hooks';
import {
  EDITABLE,
  STEPS,
  electionHref,
  emptyForm,
  firstBadStep,
  formFromDetail,
  minStageHoursOf,
  stepErrors,
  stepOfField,
  toInput,
  toPatch,
  type ElectionForm,
  type FormErrors,
  type Step,
} from './electionForm';
import { MemberPicker } from './parts';

/** Codes whose message belongs to one wizard step. */
const CODE_STEP: Record<string, Step> = {
  ELECTION_SEATS_INVALID: 0,
  ELECTION_CONFLICT_OF_INTEREST: 1,
  ELECTION_OFFICER_INVALID: 1,
  ELECTION_TIMELINE_INVALID: 2,
};

/**
 * Election wizard (spec 11.1, 8.7): seats and categories (`seatsProblem`), the returning officer and the voter and
 * candidate rules (eligibility plan key), then the timeline (`timelineProblem`) and the new committee's term.
 * Editing: a DRAFT changes whole; once ANNOUNCED only the timeline and the officer until nominations open.
 */
export function ElectionEditorScreen({ electionId }: { electionId?: number }) {
  const load = useElectionDetail(electionId ?? null);
  if (!electionId) return <Editor />;
  if (load.error) {
    if (isPlanError(load.error)) return <PlanLocked title="Elections" />;
    return (
      <Page>
        <ErrorState
          error={plainGovernanceError(load.error)}
          action={
            <Button size="sm" onClick={load.reload}>
              Try again
            </Button>
          }
        />
      </Page>
    );
  }
  if (load.loading || !load.data)
    return (
      <Page>
        <div aria-busy="true" aria-label="Loading" className="skeleton h-64 w-full" />
      </Page>
    );
  if (!EDITABLE.includes(load.data.status))
    return (
      <Page>
        <PageHead title={load.data.title} />
        <Card title="This election can no longer be edited">
          <p className="mb-3 text-[14px] text-muted">
            Only a draft, or the timeline and officer of an announced election before nominations open, can
            change.
          </p>
          <Link href={electionHref(load.data.id)} className="font-semibold text-navy">
            Back to the election
          </Link>
        </Card>
      </Page>
    );
  return <Editor detail={load.data} key={load.data.version} />;
}

function Editor({ detail }: { detail?: ElectionDetail }) {
  const caps = useGovernanceCaps();
  const router = useRouter();
  const toast = useToast();
  const settings = useGovernanceSettings(caps.settings.read);
  const minHours = minStageHoursOf(settings.data);
  const [form, setForm] = useState<ElectionForm>(() => (detail ? formFromDetail(detail) : emptyForm()));
  const [step, setStep] = useState<Step>(0);
  const [errors, setErrors] = useState<FormErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const announced = detail?.status === 'ANNOUNCED';
  /** Seats and rules are fixed once announced (the roll is frozen). */
  const locked = announced;
  const allowed = detail ? caps.elections.edit : caps.elections.create;
  const withRules = caps.elections.eligibility;
  const set = <K extends keyof ElectionForm>(k: K, v: ElectionForm[K]) => setForm(f => ({ ...f, [k]: v }));
  const setCat = (i: number, k: 'key' | 'label' | 'seats', v: string) =>
    setForm(f => ({ ...f, categories: f.categories.map((c, j) => (j === i ? { ...c, [k]: v } : c)) }));

  /** Errors of one step; once announced only the officer and the timeline are checked. */
  const errorsOf = (s: Step): FormErrors => {
    if (!locked) return stepErrors(s, form, minHours);
    if (s === 0) return {};
    if (s === 1) return form.officer ? {} : { returningOfficerUserId: 'Choose the returning officer.' };
    return stepErrors(2, form, minHours);
  };
  const check = (s: Step) => {
    const e = errorsOf(s);
    setErrors(e);
    return Object.keys(e).length === 0;
  };
  const next = () => {
    if (check(step)) setStep((step + 1) as Step);
  };

  const save = async () => {
    setError(null);
    const bad = locked
      ? (([1, 2] as Step[]).find(s => Object.keys(errorsOf(s)).length > 0) ?? null)
      : firstBadStep(form, minHours);
    if (bad !== null) {
      setStep(bad);
      setErrors(errorsOf(bad));
      return;
    }
    setBusy(true);
    try {
      const saved = detail
        ? await electionsService.update(detail.id, toPatch(form, detail, withRules))
        : await electionsService.create(toInput(form, withRules));
      toast.show(detail ? 'Election saved.' : 'Election draft created.');
      router.push(electionHref(saved.id || detail?.id || 0));
    } catch (e) {
      const fields = fieldErrorsOf(e);
      const first = Object.keys(fields)[0];
      const code = e instanceof ApiError ? e.code : '';
      if (first) {
        setErrors(fields);
        setStep(stepOfField(first));
      } else if (code in CODE_STEP) {
        setStep(CODE_STEP[code]);
        if (code === 'ELECTION_CONFLICT_OF_INTEREST' || code === 'ELECTION_OFFICER_INVALID')
          setErrors({ returningOfficerUserId: governanceError(e) });
      }
      setError(
        isStale(e)
          ? 'Someone else changed this election just now. Reload the page and try again.'
          : governanceError(e),
      );
    } finally {
      setBusy(false);
    }
  };

  if (!allowed)
    return (
      <Page>
        <ErrorState title="You cannot change elections" />
      </Page>
    );

  return (
    <Page>
      <PageHead
        title={detail ? `Edit ${detail.title}` : 'New election'}
        sub={
          announced
            ? 'Announced: only the timeline and the returning officer can change until nominations open.'
            : 'A draft until it is announced. Announcing freezes the voter list and sends the notice.'
        }
      />
      <ol aria-label="Steps" className="mb-4 flex flex-wrap gap-2">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button
              type="button"
              aria-current={i === step ? 'step' : undefined}
              onClick={() => i < step && setStep(i as Step)}
              className={`rounded-full px-3 py-1 text-[12.5px] font-semibold ${i <= step ? 'bg-navy text-[#FDF8EE]' : 'bg-white/60 text-muted'}`}
            >
              {i + 1}. {s}
            </button>
          </li>
        ))}
      </ol>
      {error && (
        <div className="mb-3" data-testid="election-save-error">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      <Card>
        {step === 0 && (
          <fieldset disabled={locked}>
            <legend className="mb-3 text-[16px] font-bold">Seats and categories</legend>
            <Input
              label="Title"
              required
              value={form.title}
              maxLength={200}
              onChange={e => set('title', e.target.value)}
              error={errors.title}
            />
            <Textarea
              label="Description"
              value={form.description}
              maxLength={2000}
              onChange={e => set('description', e.target.value)}
              error={errors.description}
            />
            <Input
              label="Committee size (seats)"
              required
              inputMode="numeric"
              value={form.totalSeats}
              onChange={e => set('totalSeats', e.target.value.trim())}
              error={errors.totalSeats}
              hint="3 to 25 seats, the sum of the categories below."
            />
            <h3 className="mb-2 mt-2 text-[14px] font-bold">Seat categories</h3>
            <p className="mb-2 text-[13px] text-muted">
              The first category is GENERAL. Add reserved seats (for example women) where the bye-laws require
              them; the returning officer checks who qualifies at scrutiny.
            </p>
            {form.categories.map((c, i) => (
              <div
                key={i}
                className="grid gap-x-3 sm:grid-cols-[1fr_1.4fr_110px_auto]"
                data-testid={`category-${i}`}
              >
                <Input
                  label={`Category ${i + 1} key`}
                  value={c.key}
                  readOnly={i === 0}
                  onChange={e => setCat(i, 'key', e.target.value.toUpperCase())}
                  error={errors[`seatCategories.${i}.key`]}
                />
                <Input
                  label={`Category ${i + 1} name`}
                  value={c.label}
                  onChange={e => setCat(i, 'label', e.target.value)}
                  error={errors[`seatCategories.${i}.label`]}
                />
                <Input
                  label={`Category ${i + 1} seats`}
                  inputMode="numeric"
                  value={c.seats}
                  onChange={e => setCat(i, 'seats', e.target.value.trim())}
                  error={errors[`seatCategories.${i}.seats`]}
                />
                {i > 0 && !locked ? (
                  <div className="pt-7">
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Remove category ${i + 1}`}
                      onClick={() =>
                        set(
                          'categories',
                          form.categories.filter((_, j) => j !== i),
                        )
                      }
                    >
                      Remove
                    </Button>
                  </div>
                ) : (
                  <span />
                )}
              </div>
            ))}
            {form.categories.length < 6 && !locked && (
              <Button
                size="sm"
                variant="glass"
                onClick={() => set('categories', [...form.categories, { key: '', label: '', seats: '' }])}
              >
                Add a category
              </Button>
            )}
            {errors.seatCategories && (
              <p role="alert" className="mt-2 text-[13px] font-medium text-bad">
                {errors.seatCategories}
              </p>
            )}
          </fieldset>
        )}

        {step === 1 && (
          <div>
            <h2 className="mb-3 text-[16px] font-bold">Returning officer</h2>
            <p className="mb-2 text-[13px] text-muted">
              An active member who will not stand, propose or second. An outside officer is invited first from
              Team with a read-only role. Only the officer can scrutinise, count and declare.
            </p>
            <MemberPicker
              label="Returning officer"
              value={form.officer}
              onPick={p => set('officer', p)}
              error={errors.returningOfficerUserId}
            />
            <fieldset disabled={locked} className="mt-4">
              <legend className="mb-2 text-[16px] font-bold">Who votes</legend>
              <Select
                label="Voters"
                value={form.audience}
                onChange={e => set('audience', e.target.value as ElectionForm['audience'])}
                options={[
                  { value: 'OWNERS', label: 'Owners' },
                  { value: 'RESIDENTS', label: 'Owners and tenants (when tenants may vote)' },
                ]}
              />
              <Select
                label="Vote basis"
                value={form.voteBasis}
                onChange={e => set('voteBasis', e.target.value as ElectionForm['voteBasis'])}
                options={[
                  { value: 'UNIT', label: 'One vote per flat' },
                  { value: 'MEMBER', label: 'One vote per member' },
                ]}
              />
              {withRules ? (
                <>
                  <Checkbox
                    label="Only flats with dues cleared may vote"
                    checked={form.voterDuesCleared}
                    onChange={e => set('voterDuesCleared', e.target.checked)}
                  />
                  {form.voterDuesCleared && (
                    <Input
                      label="Dues allowed for voters (₹)"
                      inputMode="decimal"
                      value={form.voterMaxDues}
                      onChange={e => set('voterMaxDues', e.target.value)}
                      error={errors.voterMaxDues}
                    />
                  )}
                  <h3 className="mb-2 mt-2 text-[16px] font-bold">Who may stand</h3>
                  <Checkbox
                    label="Owners and co-owners only"
                    checked={form.ownersOnly}
                    onChange={e => set('ownersOnly', e.target.checked)}
                  />
                  <Checkbox
                    label="Candidate's flat must have dues cleared"
                    checked={form.candidateDuesCleared}
                    onChange={e => set('candidateDuesCleared', e.target.checked)}
                  />
                  {form.candidateDuesCleared && (
                    <Input
                      label="Dues allowed for candidates (₹)"
                      inputMode="decimal"
                      value={form.candidateMaxDues}
                      onChange={e => set('candidateMaxDues', e.target.value)}
                      error={errors.candidateMaxDues}
                    />
                  )}
                  <Input
                    label="Minimum ownership (months)"
                    inputMode="numeric"
                    value={form.minOwnershipMonths}
                    onChange={e => set('minOwnershipMonths', e.target.value.trim())}
                    error={errors.minOwnershipMonths}
                  />
                  <Checkbox
                    label="One candidate per flat"
                    checked={form.onePerFlat}
                    onChange={e => set('onePerFlat', e.target.checked)}
                  />
                  <Checkbox
                    label="Candidates must live in the society"
                    checked={form.residingOnly}
                    onChange={e => set('residingOnly', e.target.checked)}
                  />
                </>
              ) : (
                <Alert tone="info">
                  Your plan uses the standard rules: dues must be cleared to vote and stand, owners only, one
                  candidate per flat. Custom eligibility rules need a higher plan.
                </Alert>
              )}
            </fieldset>
          </div>
        )}

        {step === 2 && (
          <div>
            <h2 className="mb-1 text-[16px] font-bold">Timeline</h2>
            <p className="mb-3 text-[13px] text-muted">
              Society time. Each stage lasts at least {minHours} hours; polling stays open at least 6 hours.
              The server clock decides every deadline.
            </p>
            {TIMELINE_KEYS.map(k => (
              <Input
                key={k}
                label={ELECTION_STAGE_LABEL[k]}
                type="datetime-local"
                required
                value={form.timeline[k]}
                onChange={e => set('timeline', { ...form.timeline, [k]: e.target.value })}
                error={errors[k]}
              />
            ))}
            <fieldset disabled={locked}>
              <legend className="mb-2 mt-2 text-[16px] font-bold">Term of the new committee</legend>
              <div className="grid gap-x-3 sm:grid-cols-2">
                <Input
                  label="Term starts"
                  type="date"
                  value={form.termStartDate}
                  onChange={e => set('termStartDate', e.target.value)}
                  error={errors.termStartDate}
                />
                <Input
                  label="Term ends"
                  type="date"
                  value={form.termEndDate}
                  onChange={e => set('termEndDate', e.target.value)}
                  error={errors.termEndDate}
                />
              </div>
            </fieldset>
          </div>
        )}

        <div className="mt-4 flex flex-wrap justify-between gap-2 border-t border-[var(--line)] pt-4">
          <span>
            {step > 0 && (
              <Button variant="ghost" onClick={() => (setErrors({}), setStep((step - 1) as Step))}>
                Back
              </Button>
            )}
          </span>
          <span className="flex gap-2">
            <Link
              href={detail ? electionHref(detail.id) : '/admin/governance/elections'}
              className="self-center px-3 text-[14px] font-semibold text-navy"
            >
              Cancel
            </Link>
            {step < 2 ? (
              <Button onClick={next}>Next</Button>
            ) : (
              <Button loading={busy} onClick={save}>
                {detail ? 'Save changes' : 'Create draft'}
              </Button>
            )}
          </span>
        </div>
      </Card>
    </Page>
  );
}
