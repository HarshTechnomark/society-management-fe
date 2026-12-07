'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Page, PageHead } from '@/components/common/PageHead';
import { FlatPicker, FormDialog, Segments } from '@/components/residents/common';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { useLoad } from '@/hooks/useLoad';
import { inr } from '@/lib/money';
import { societyToday } from '@/services/documentsMappers';
import { violationsService } from '@/services/documents.rulebook';
import { residentsService } from '@/services/residents.service';
import type { ViolationListQuery, ViolationStatus } from '@/types/documents';
import { VIOLATION_STATUS_CHIP, documentsError, fieldErrorsOf } from '../format';
import { useDocumentsCaps, useRules, useViolations } from '../hooks';
import {
  EvidenceField,
  RULES_HREF,
  RuleLoad,
  addDays,
  dayText,
  violationHref,
  type EvidenceItem,
} from './parts';

export type ViolationSegment = 'all' | 'open' | 'fined' | 'appeals' | 'closed';
export const VIOLATION_SEGMENTS: { key: ViolationSegment; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'open', label: 'Open' },
  { key: 'fined', label: 'Fined' },
  { key: 'appeals', label: 'Appeals' },
  { key: 'closed', label: 'Closed' },
];
const SEGMENT_STATUS: Record<ViolationSegment, ViolationStatus[] | undefined> = {
  all: undefined,
  open: ['REPORTED', 'NOTICE_SENT', 'HEARING_SCHEDULED'],
  fined: ['FINED'],
  appeals: ['APPEAL_PENDING'],
  closed: ['WARNED', 'WAIVED', 'DISMISSED', 'CLOSED'],
};

/** 8.9 list query of a segment, rule, repeat-offender switch and page. */
export function violationQuery(
  segment: ViolationSegment,
  ruleKey: string,
  repeat: boolean,
  page: number,
): ViolationListQuery {
  const out: ViolationListQuery = { page, limit: 20 };
  if (SEGMENT_STATUS[segment]) out.status = SEGMENT_STATUS[segment];
  if (ruleKey) out.ruleKey = ruleKey;
  if (repeat) out.isRepeatOffender = true;
  return out;
}

// ---------------------------------------------------------------- record a violation (BR-23-50)

/** Rules with a published version (a draft of a newer version keeps the published one in force). */
function usePublishedRules() {
  const load = useRules({ limit: 100 });
  return (load.data?.items ?? []).filter(r => r.published);
}

export function RecordViolationDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (id: number) => void;
}) {
  const rules = usePublishedRules();
  const today = societyToday();
  const earliest = addDays(today, -90);
  const [unit, setUnit] = useState<{ id: number; label: string } | null>(null);
  const [ruleKey, setRuleKey] = useState('');
  const [occurredOn, setOccurredOn] = useState(today);
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [offender, setOffender] = useState('');
  const [evidence, setEvidence] = useState<EvidenceItem[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const people = useLoad(
    () =>
      unit
        ? residentsService
            .residents({ unitId: unit.id, status: 'ACTIVE', limit: 50 })
            .then(r => r.items.map(p => ({ id: p.id, name: p.name })))
        : Promise.resolve(null),
    unit?.id ?? 0,
  );
  return (
    <FormDialog
      title="Record a violation"
      description="The flat is told only after a notice is sent. Your name is never shown to them."
      submitLabel="Record violation"
      wide
      onClose={onClose}
      onDone={onClose}
      onSubmit={async () => {
        const bad: Record<string, string> = {};
        if (!unit) bad.unitId = 'Pick the flat.';
        if (!ruleKey) bad.ruleKey = 'Pick the rule.';
        if (!/^\d{4}-\d{2}-\d{2}$/.test(occurredOn) || occurredOn > today || occurredOn < earliest)
          bad.occurredOn = 'Pick a date in the last 90 days.';
        const text = description.trim();
        if (text.length < 10 || text.length > 1000) bad.description = 'Describe it in 10 to 1000 characters.';
        if (location.trim().length > 150) bad.location = 'Use at most 150 characters.';
        if (evidence.some(x => x.busy)) bad.evidenceFileIds = 'Wait for the files to finish uploading.';
        else if (evidence.some(x => x.error)) bad.evidenceFileIds = 'Remove the files that failed.';
        setErrors(bad);
        if (Object.keys(bad).length || !unit) return { error: '' };
        try {
          const created = await violationsService.create({
            unitId: unit.id,
            ruleKey,
            occurredOn,
            description: text,
            ...(location.trim() ? { location: location.trim() } : {}),
            ...(offender ? { offenderResidentId: Number(offender) } : {}),
            ...(evidence.length
              ? { evidenceFileIds: evidence.flatMap(x => (x.fileId ? [x.fileId] : [])) }
              : {}),
          });
          onCreated(created.id);
          return { message: `Violation recorded for ${unit.label}.` };
        } catch (e) {
          setErrors(fieldErrorsOf(e));
          return { error: documentsError(e) };
        }
      }}
    >
      <FlatPicker
        value={unit?.id ?? null}
        error={errors.unitId}
        onChange={(id, label) => {
          setUnit(id ? { id, label } : null);
          setOffender('');
        }}
      />
      {unit && (
        <Select
          label="Who did it (optional)"
          value={offender}
          error={errors.offenderResidentId}
          disabled={people.loading}
          onChange={e => setOffender(e.target.value)}
          options={[
            { value: '', label: people.loading ? 'Loading residents…' : 'Not known / the flat' },
            ...(people.data ?? []).map(p => ({ value: String(p.id), label: p.name })),
          ]}
        />
      )}
      <Select
        label="Rule"
        value={ruleKey}
        error={errors.ruleKey}
        onChange={e => setRuleKey(e.target.value)}
        options={[
          { value: '', label: rules.length ? 'Choose a published rule' : 'No published rule yet' },
          ...rules.map(r => ({ value: r.ruleKey, label: r.title })),
        ]}
      />
      <Input
        label="When it happened"
        type="date"
        min={earliest}
        max={today}
        value={occurredOn}
        error={errors.occurredOn}
        onChange={e => setOccurredOn(e.target.value)}
      />
      <Textarea
        label="What happened"
        rows={4}
        maxLength={1000}
        value={description}
        error={errors.description}
        onChange={e => setDescription(e.target.value)}
      />
      <Input
        label="Where (optional)"
        maxLength={150}
        value={location}
        error={errors.location}
        onChange={e => setLocation(e.target.value)}
      />
      <EvidenceField items={evidence} onChange={setEvidence} error={errors.evidenceFileIds} />
    </FormDialog>
  );
}

// ---------------------------------------------------------------- list

/**
 * Violations (spec 11.1, 8.9): status segments, rule filter (`?ruleKey=` from the rule book), repeat offenders, the
 * fine of fined rows, "Record violation" for `documents.rules.create`. A row opens the step tracker.
 */
export function ViolationsScreen() {
  const caps = useDocumentsCaps();
  const router = useRouter();
  const params = useSearchParams();
  const [segment, setSegment] = useState<ViolationSegment>('all');
  const [ruleKey, setRuleKey] = useState(params.get('ruleKey') ?? '');
  const [repeat, setRepeat] = useState(false);
  const [page, setPage] = useState(1);
  const [recording, setRecording] = useState(false);
  const rules = useRules({ limit: 100 });
  const load = useViolations(violationQuery(segment, ruleKey, repeat, page));
  const filtered = segment !== 'all' || !!ruleKey || repeat;

  return (
    <Page>
      <PageHead
        title="Violations"
        sub="Breaches of the rule book: notice, response, hearing, decision and appeal. The flat never sees who reported it."
        actions={
          <>
            <Link href={RULES_HREF} className={buttonClasses('glass', 'md')}>
              Rule book
            </Link>
            {caps.violations.record && <Button onClick={() => setRecording(true)}>Record violation</Button>}
          </>
        }
      />
      <div className="mb-1 flex flex-wrap items-end gap-3">
        <div className="min-w-[220px]">
          <Select
            label="Rule"
            value={ruleKey}
            onChange={e => (setRuleKey(e.target.value), setPage(1))}
            options={[
              { value: '', label: 'All rules' },
              ...(rules.data?.items ?? []).map(r => ({ value: r.ruleKey, label: r.title })),
              ...(ruleKey && !rules.data?.items.some(r => r.ruleKey === ruleKey)
                ? [{ value: ruleKey, label: ruleKey }]
                : []),
            ]}
          />
        </div>
        <div className="mb-4">
          <Checkbox
            label="Repeat offenders only"
            checked={repeat}
            onChange={e => (setRepeat(e.target.checked), setPage(1))}
          />
        </div>
      </div>
      <Segments
        label="Violation status"
        options={VIOLATION_SEGMENTS}
        value={segment}
        onChange={k => (setSegment(k), setPage(1))}
      />
      <RuleLoad
        load={load}
        feature="Violations"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: filtered ? 'Nothing here' : 'No violations',
          text: filtered ? 'No violation matches these filters.' : 'Recorded violations show here.',
        }}
      >
        {data => (
          <>
            <Table cards caption="Violations" head={['Flat', 'Rule', 'Happened', 'Status', 'Fine']}>
              {data.items.map(v => {
                const [label, tone] = VIOLATION_STATUS_CHIP[v.status] ?? [v.status, 'neutral'];
                return (
                  <tr key={v.id} className={tr}>
                    <td data-label="Flat" className={td}>
                      <Link href={violationHref(v.id)} className="block font-semibold text-navy">
                        {v.unitLabel}
                      </Link>
                      {v.offenderName && (
                        <span className="block text-[12.5px] text-muted">{v.offenderName}</span>
                      )}
                    </td>
                    <td data-label="Rule" className={td}>
                      <span className="block">{v.rule.title}</span>
                      <span className="block text-[12.5px] text-muted">
                        {v.offenceNo ? `Offence ${v.offenceNo}` : ''}
                        {v.source === 'SYSTEM' ? `${v.offenceNo ? ' · ' : ''}from another module` : ''}
                      </span>
                    </td>
                    <td data-label="Happened" className={td}>
                      {dayText(v.occurredOn)}
                    </td>
                    <td data-label="Status" className={td}>
                      <span className="flex flex-wrap gap-1">
                        <Chip tone={tone}>{label}</Chip>
                        {v.isRepeatOffender && <Chip tone="bad">Repeat offender</Chip>}
                      </span>
                    </td>
                    <td data-label="Fine" className={td}>
                      {v.finePaise != null ? inr(v.finePaise) : '-'}
                    </td>
                  </tr>
                );
              })}
            </Table>
            <Pager
              page={page}
              totalPages={data.pagination?.totalPages ?? 1}
              onPage={setPage}
              label="Pages of violations"
            />
          </>
        )}
      </RuleLoad>
      {recording && (
        <RecordViolationDialog
          onClose={() => setRecording(false)}
          onCreated={id => router.push(violationHref(id))}
        />
      )}
    </Page>
  );
}
