'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { useMe } from '@/lib/auth';
import { inr } from '@/lib/money';
import { societyToday } from '@/services/documentsMappers';
import { rulesService } from '@/services/documents.rulebook';
import { RULE_CATEGORIES, type RuleCategory, type RuleView } from '@/types/documents';
import {
  RULE_CATEGORY_LABEL,
  RULE_STATUS_CHIP,
  documentsError,
  escalatedFine,
  escalationPercent,
  fieldErrorsOf,
  isStale,
} from '../format';
import { useAckSummary, useDocumentsCaps, useRule } from '../hooks';
import { RULES_HREF, RuleLoad, addDays, dateTime, dayText, ruleHref, useRuleActions } from './parts';
import {
  createBody,
  emptyRuleForm,
  escalationOf,
  patchBody,
  ruleErrors,
  ruleFormOf,
  rupeesOrZero,
  type RuleForm,
} from './ruleForm';

// ---------------------------------------------------------------- form fields

/** The editor fields of BR-23-46; `errors` uses API field keys. */
function RuleFields({
  form,
  set,
  errors,
  isNew,
}: {
  form: RuleForm;
  set: (patch: Partial<RuleForm>) => void;
  errors: Record<string, string>;
  isNew: boolean;
}) {
  const steps = escalationOf(form.escalation);
  const base = rupeesOrZero(form.defaultFine);
  const max = rupeesOrZero(form.maxFine);
  const preview = [1, ...steps.map(s => s.offenceNo)];
  return (
    <>
      <Card title="Rule">
        {isNew ? (
          <Input
            label="Rule key"
            value={form.ruleKey}
            error={errors.ruleKey}
            hint="Stays the same across versions, for example PETS_LEASH."
            onChange={e => set({ ruleKey: e.target.value.toUpperCase() })}
          />
        ) : (
          <Input label="Rule key" value={form.ruleKey} readOnly />
        )}
        <Input
          label="Title"
          value={form.title}
          error={errors.title}
          maxLength={150}
          onChange={e => set({ title: e.target.value })}
        />
        <Select
          label="Category"
          value={form.category}
          error={errors.category}
          onChange={e => set({ category: e.target.value as RuleCategory })}
          options={RULE_CATEGORIES.map(c => ({ value: c, label: RULE_CATEGORY_LABEL[c] }))}
        />
        <Textarea
          label="Rule text"
          rows={8}
          value={form.body}
          error={errors.body}
          hint="Plain text. Line breaks are kept."
          onChange={e => set({ body: e.target.value })}
        />
        <div className="grid gap-x-3 sm:grid-cols-2">
          <Input
            label="Bye-law reference (optional)"
            value={form.bylawRef}
            error={errors.bylawRef}
            maxLength={100}
            onChange={e => set({ bylawRef: e.target.value })}
          />
          <Input
            label="Resolution number (optional)"
            value={form.resolutionRef}
            error={errors.resolutionRef}
            maxLength={100}
            onChange={e => set({ resolutionRef: e.target.value })}
          />
        </div>
        <Checkbox
          label="Members must acknowledge this rule (a notice goes out when it is published)"
          checked={form.requiresAck}
          onChange={e => set({ requiresAck: e.target.checked })}
        />
      </Card>
      <Card title="Fine" className="mt-4">
        <Checkbox
          label="Breaking this rule can be fined"
          checked={form.isFineable}
          onChange={e => set({ isFineable: e.target.checked })}
        />
        {form.isFineable && (
          <>
            <div className="mt-3 grid gap-x-3 sm:grid-cols-2">
              <Input
                label="Usual fine (₹)"
                inputMode="decimal"
                value={form.defaultFine}
                error={errors.defaultFinePaise}
                onChange={e => set({ defaultFine: e.target.value })}
              />
              <Input
                label="Largest fine allowed (₹)"
                inputMode="decimal"
                value={form.maxFine}
                error={errors.maxFinePaise}
                hint="At most ₹10,000."
                onChange={e => set({ maxFine: e.target.value })}
              />
            </div>
            <Checkbox
              label="The first offence gets a warning, not a fine"
              checked={form.firstOffenceWarning}
              onChange={e => set({ firstOffenceWarning: e.target.checked })}
            />
            <fieldset className="mt-4" aria-label="Escalation">
              <legend className="text-[14px] font-semibold">Repeat offences</legend>
              <p className="mb-2 text-[12.5px] text-muted">
                From an offence number on, the usual fine is multiplied (150 % = one and a half times).
                Repeats count within the window set in Documents settings.
              </p>
              {form.escalation.map((row, i) => (
                <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-start gap-x-3">
                  <Input
                    label={`Step ${i + 1}: from offence`}
                    inputMode="numeric"
                    value={row.offenceNo}
                    error={errors[`escalation.${i}.offenceNo`]}
                    onChange={e =>
                      set({
                        escalation: form.escalation.map((r, j) =>
                          j === i ? { ...r, offenceNo: e.target.value } : r,
                        ),
                      })
                    }
                  />
                  <Input
                    label={`Step ${i + 1}: fine (%)`}
                    inputMode="numeric"
                    value={row.multiplierPercent}
                    error={errors[`escalation.${i}.multiplierPercent`]}
                    onChange={e =>
                      set({
                        escalation: form.escalation.map((r, j) =>
                          j === i ? { ...r, multiplierPercent: e.target.value } : r,
                        ),
                      })
                    }
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    className="mt-7"
                    aria-label={`Remove step ${i + 1}`}
                    onClick={() => set({ escalation: form.escalation.filter((_, j) => j !== i) })}
                  >
                    Remove
                  </Button>
                </div>
              ))}
              {form.escalation.length < 10 && (
                <Button
                  variant="glass"
                  size="sm"
                  onClick={() => {
                    const last = Number(form.escalation.at(-1)?.offenceNo) || 1;
                    set({
                      escalation: [
                        ...form.escalation,
                        { offenceNo: String(Math.min(20, last + 1)), multiplierPercent: '150' },
                      ],
                    });
                  }}
                >
                  Add a step
                </Button>
              )}
            </fieldset>
            <FinePreview offences={preview} base={base} steps={steps} max={max} />
          </>
        )}
      </Card>
    </>
  );
}

/** BR-23-55 preview: the suggested fine per offence (capped by the largest fine and ₹10,000). */
function FinePreview({
  offences,
  base,
  steps,
  max,
  firstWarning,
}: {
  offences: number[];
  base: number;
  steps: ReturnType<typeof escalationOf>;
  max: number;
  firstWarning?: boolean;
}) {
  const list = [...new Set(offences)].sort((a, b) => a - b);
  return (
    <div className="mt-3 rounded-[14px] bg-white/50 p-3" data-testid="fine-preview">
      <p className="mb-1 text-[13px] font-semibold">Suggested fine</p>
      <ul className="text-[13.5px]">
        {list.map(n => (
          <li key={n}>
            Offence {n}
            {n > 1 ? ' and later' : ''}:{' '}
            {n === 1 && firstWarning
              ? 'a warning'
              : `${inr(escalatedFine(base, steps, n, max))} (${escalationPercent(steps, n)} %)`}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------- new rule

function NewRule() {
  const router = useRouter();
  const toast = useToast();
  const [form, setForm] = useState<RuleForm>(emptyRuleForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const bad = ruleErrors(form, true);
    setErrors(bad);
    setError(null);
    if (Object.keys(bad).length) return;
    setBusy(true);
    try {
      const r = await rulesService.create(createBody(form));
      toast.show('Draft saved. Someone else must publish it.');
      router.replace(ruleHref(r.id));
    } catch (e) {
      setErrors(fieldErrorsOf(e));
      setError(documentsError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Page>
      <PageHead
        title="New rule"
        sub="Saved as a draft. Someone other than you publishes it."
        actions={
          <Link href={RULES_HREF} className="text-[14px] font-semibold text-navy underline">
            Back to the rule book
          </Link>
        }
      />
      {error && (
        <div className="mb-3">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      <RuleFields form={form} set={p => setForm(f => ({ ...f, ...p }))} errors={errors} isNew />
      <div className="mt-4 flex justify-end">
        <Button loading={busy} onClick={save}>
          Save draft
        </Button>
      </div>
    </Page>
  );
}

// ---------------------------------------------------------------- one version

function PublishDialog({
  rule,
  onClose,
  onDone,
}: {
  rule: RuleView;
  onClose: () => void;
  onDone: () => void;
}) {
  const today = societyToday();
  const last = addDays(today, 90);
  const [from, setFrom] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const submit = async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || from < today || from > last) {
      setError('Pick a date from today to 90 days ahead.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await rulesService.publish(rule.id, { version: rule.version, effectiveFrom: from });
      toast.show(
        rule.requiresAck ? 'Rule published. Members are asked to acknowledge it.' : 'Rule published.',
      );
      onDone();
    } catch (e) {
      setError(isStale(e) ? 'Someone else changed this rule. Reload and try again.' : documentsError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Publish version ${rule.versionNo}`}
      description="The version in force now is replaced from this date. Violations keep the version they were raised under."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} onClick={submit}>
            Publish
          </Button>
        </>
      }
    >
      {error && <Alert tone="bad">{error}</Alert>}
      <Input
        label="In force from"
        type="date"
        min={today}
        max={last}
        value={from}
        onChange={e => setFrom(e.target.value)}
      />
    </Modal>
  );
}

function AckProgress({ rule }: { rule: RuleView }) {
  const load = useAckSummary(rule.ackNoticeId ? rule.id : null);
  if (!rule.ackNoticeId)
    return <p className="text-[13.5px] text-muted">The notice goes out when this version is published.</p>;
  return (
    <RuleLoad load={load} feature="Acknowledgements" rows={1}>
      {a => (
        <div data-testid="ack-progress">
          <p className="mb-1 text-[14px]">
            {a.acknowledged} of {a.audience} members acknowledged ({Number(a.percent).toFixed(0)} %)
          </p>
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-black/10"
            role="progressbar"
            aria-label="Acknowledged"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(Number(a.percent))}
          >
            <div className="h-full bg-navy" style={{ width: `${Math.min(100, Number(a.percent))}%` }} />
          </div>
        </div>
      )}
    </RuleLoad>
  );
}

function RuleDetail({ rule, reload }: { rule: RuleView; reload: () => void }) {
  const router = useRouter();
  const caps = useDocumentsCaps();
  const { me } = useMe();
  const toast = useToast();
  const actions = useRuleActions(reload);
  const isDraft = rule.status === 'DRAFT';
  const editable = isDraft && caps.rules.edit;
  const [form, setForm] = useState<RuleForm>(() => ruleFormOf(rule));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dialog, setDialog] = useState<'publish' | 'retire' | 'delete' | null>(null);
  const hasDraft = rule.history.some(h => h.status === 'DRAFT');
  const isAuthor = !!me && !!rule.createdBy && rule.createdBy.id === me.user.id;
  const [label, tone] = RULE_STATUS_CHIP[rule.status] ?? [rule.status, 'neutral'];

  const save = async () => {
    const bad = ruleErrors(form, false);
    setErrors(bad);
    if (Object.keys(bad).length) return;
    await actions.run(
      'save',
      () =>
        rulesService.update(rule.id, patchBody(form, rule.version)).catch(e => {
          setErrors(fieldErrorsOf(e));
          throw e;
        }),
      'Draft saved.',
    );
  };
  const newVersion = async () => {
    try {
      const r = await rulesService.newVersion(rule.id);
      toast.show(`Draft version ${r.versionNo} made from this one.`);
      router.push(ruleHref(r.id));
    } catch (e) {
      actions.fail(e);
    }
  };

  return (
    <>
      <PageHead
        title={rule.title}
        sub={`Version ${rule.versionNo} · ${RULE_CATEGORY_LABEL[rule.category] ?? rule.category} · ${rule.ruleKey}`}
        actions={
          <>
            <Chip tone={tone}>{label}</Chip>
            {isDraft && caps.rules.approve && (
              <Button
                onClick={() => setDialog('publish')}
                disabled={isAuthor}
                title={isAuthor ? 'Someone other than the author publishes it.' : undefined}
              >
                Publish
              </Button>
            )}
            {!isDraft && !hasDraft && caps.rules.create && (
              <Button variant="glass" onClick={newVersion}>
                New version
              </Button>
            )}
            {rule.status === 'PUBLISHED' && caps.rules.approve && !rule.isSystem && (
              <Button variant="danger" onClick={() => setDialog('retire')}>
                Retire
              </Button>
            )}
            {isDraft && caps.rules.edit && (
              <Button variant="ghost" onClick={() => setDialog('delete')}>
                Delete draft
              </Button>
            )}
          </>
        }
      />
      <p className="-mt-3 mb-4 text-[14px]">
        <Link href={RULES_HREF} className="font-semibold text-navy underline">
          Back to the rule book
        </Link>
      </p>
      {actions.banner}
      {isDraft && (
        <div className="mb-3">
          <Alert tone="info">
            This is a draft{rule.createdBy ? ` by ${rule.createdBy.name}` : ''}. Someone other than its author
            publishes it.
          </Alert>
        </div>
      )}
      {rule.status === 'RETIRED' && (
        <div className="mb-3">
          <Alert tone="warn">
            Retired on {dateTime(rule.retiredAt)}
            {rule.retireReason ? `: ${rule.retireReason}` : '.'} Open violations go on under their version.
          </Alert>
        </div>
      )}
      {rule.isSystem && rule.status === 'PUBLISHED' && (
        <div className="mb-3">
          <Alert tone="info">
            This is a standard rule. It cannot be retired; publish a new version instead.
          </Alert>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <div>
          {editable ? (
            <>
              <RuleFields
                form={form}
                set={p => setForm(f => ({ ...f, ...p }))}
                errors={errors}
                isNew={false}
              />
              <div className="mt-4 flex justify-end">
                <Button loading={actions.busy === 'save'} onClick={save}>
                  Save draft
                </Button>
              </div>
            </>
          ) : (
            <ReadOnlyRule rule={rule} />
          )}
        </div>
        <div className="flex flex-col gap-4">
          <Card title="Status">
            <dl className="text-[14px]">
              <Row label="In force from">{dayText(rule.effectiveFrom)}</Row>
              <Row label="Published">
                {rule.publishedAt
                  ? `${dateTime(rule.publishedAt)}${rule.publishedBy ? ` by ${rule.publishedBy.name}` : ''}`
                  : '-'}
              </Row>
              <Row label="Written by">{rule.createdBy?.name ?? '-'}</Row>
              {rule.bylawRef && <Row label="Bye-law">{rule.bylawRef}</Row>}
              {rule.resolutionRef && <Row label="Resolution">{rule.resolutionRef}</Row>}
            </dl>
          </Card>
          {rule.requiresAck && (
            <Card title="Acknowledgements">
              <AckProgress rule={rule} />
            </Card>
          )}
          <Card title="Versions">
            <ul aria-label="Versions" className="flex flex-col gap-2 text-[14px]">
              {rule.history
                .slice()
                .sort((a, b) => b.versionNo - a.versionNo)
                .map(h => {
                  const [hl, ht] = RULE_STATUS_CHIP[h.status] ?? [h.status, 'neutral'];
                  return (
                    <li key={h.id} className="flex items-center justify-between gap-2">
                      {h.id === rule.id ? (
                        <span className="font-semibold">Version {h.versionNo} (this one)</span>
                      ) : (
                        <Link href={ruleHref(h.id)} className="font-semibold text-navy underline">
                          Version {h.versionNo}
                        </Link>
                      )}
                      <span className="flex items-center gap-2">
                        <span className="text-[12.5px] text-muted">
                          {h.effectiveFrom ? `from ${dayText(h.effectiveFrom)}` : ''}
                        </span>
                        <Chip tone={ht}>{hl}</Chip>
                      </span>
                    </li>
                  );
                })}
            </ul>
          </Card>
        </div>
      </div>
      {dialog === 'publish' && (
        <PublishDialog
          rule={rule}
          onClose={() => setDialog(null)}
          onDone={() => (setDialog(null), reload())}
        />
      )}
      <ConfirmReason
        open={dialog === 'retire'}
        title="Retire this rule?"
        description="Members no longer see it in the rule book. Open violations go on under this version."
        confirmLabel="Retire rule"
        maxLength={300}
        onCancel={() => setDialog(null)}
        onConfirm={async reason => {
          setDialog(null);
          await actions.run('retire', () => rulesService.retire(rule.id, { reason }), 'Rule retired.');
        }}
      />
      <Modal
        open={dialog === 'delete'}
        onClose={() => setDialog(null)}
        title="Delete this draft?"
        description="The draft is removed. Published versions stay as they are."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              Keep draft
            </Button>
            <Button
              variant="danger"
              loading={actions.busy === 'delete'}
              onClick={async () => {
                setDialog(null);
                try {
                  await rulesService.remove(rule.id, { version: rule.version });
                  toast.show('Draft deleted.');
                  router.push(RULES_HREF);
                } catch (e) {
                  actions.fail(e);
                }
              }}
            >
              Delete draft
            </Button>
          </>
        }
      >
        <span />
      </Modal>
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-b border-[var(--line)] py-1.5 last:border-0">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-semibold">{children}</dd>
    </div>
  );
}

function ReadOnlyRule({ rule }: { rule: RuleView }) {
  const offences = [1, ...rule.escalation.map(s => s.offenceNo)];
  return (
    <>
      <Card title="Rule">
        <p className="whitespace-pre-line text-[14.5px]" data-testid="rule-body">
          {rule.body}
        </p>
        {rule.requiresAck && (
          <p className="mt-3 text-[13px] text-muted">Members are asked to acknowledge this rule.</p>
        )}
      </Card>
      <Card title="Fine" className="mt-4">
        {rule.isFineable ? (
          <>
            <dl className="text-[14px]">
              <Row label="Usual fine">{inr(rule.defaultFinePaise)}</Row>
              <Row label="Largest fine">{inr(rule.maxFinePaise)}</Row>
              <Row label="First offence">{rule.firstOffenceWarning ? 'Warning only' : 'Can be fined'}</Row>
            </dl>
            <FinePreview
              offences={offences}
              base={rule.defaultFinePaise}
              steps={rule.escalation}
              max={rule.maxFinePaise}
              firstWarning={rule.firstOffenceWarning}
            />
          </>
        ) : (
          <p className="text-[14px] text-muted">This rule is not fined. Breaking it gets a warning.</p>
        )}
      </Card>
    </>
  );
}

/**
 * Rule book › rule (spec 11.1, 8.8, BR-23-46 to BR-23-49): `ruleId` absent → a new rule (DRAFT version 1). A draft is
 * edited by `documents.rules.edit` and published (from a date up to 90 days ahead) by `documents.rules.approve`, never
 * by its author (maker-checker). A published rule gets a new version (`documents.rules.create`) or is retired (not
 * standard rules). Shows the version history and the acknowledgement progress of the module 16 notice.
 */
export function RuleEditorScreen({ ruleId }: { ruleId?: number }) {
  if (!ruleId) return <NewRule />;
  return <ExistingRule ruleId={ruleId} />;
}

function ExistingRule({ ruleId }: { ruleId: number }) {
  const load = useRule(ruleId);
  return (
    <Page>
      <RuleLoad load={load} feature="Rule book" rows={6}>
        {/* `key` remounts the form when the version changes after a save, publish or reload. */}
        {rule => <RuleDetail key={`${rule.id}-${rule.version}`} rule={rule} reload={load.reload} />}
      </RuleLoad>
    </Page>
  );
}
