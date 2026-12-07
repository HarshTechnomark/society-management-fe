'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Page, PageHead } from '@/components/common/PageHead';
import { buttonClasses } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import {
  RULE_CATEGORIES,
  RULE_STATUSES,
  type RuleCategory,
  type RuleListQuery,
  type RuleStatus,
} from '@/types/documents';
import { RULE_CATEGORY_LABEL, RULE_STATUS_CHIP } from '../format';
import { useDocumentsCaps, useRules } from '../hooks';
import { RULES_HREF, RuleLoad, VIOLATIONS_HREF, dayText, ruleHref } from './parts';

/** 8.8 list query of the filters and page. */
export function ruleQuery(status: RuleStatus | '', category: RuleCategory | '', q: string, page: number) {
  const out: RuleListQuery = { page, limit: 20 };
  if (status) out.status = status;
  if (category) out.category = category;
  if (q.trim()) out.q = q.trim();
  return out;
}

/**
 * Rule book (spec 11.1, 8.8): one row per rule with its published and draft versions, open violations of the rule,
 * "New rule" with `documents.rules.create`. A row opens the published version (or the draft when there is none).
 */
export function RuleBookScreen() {
  const caps = useDocumentsCaps();
  const [status, setStatus] = useState<RuleStatus | ''>('');
  const [category, setCategory] = useState<RuleCategory | ''>('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const load = useRules(ruleQuery(status, category, q, page));
  const filtered = !!status || !!category || !!q.trim();

  return (
    <Page>
      <PageHead
        title="Rule book"
        sub="Society rules with their fines. A new version is a draft until someone other than its author publishes it."
        actions={
          <>
            <Link href={VIOLATIONS_HREF} className={buttonClasses('glass', 'md')}>
              Violations
            </Link>
            {caps.rules.create && (
              <Link href={`${RULES_HREF}/new`} className={buttonClasses('primary', 'md')}>
                New rule
              </Link>
            )}
          </>
        }
      />
      <div className="mb-2 flex flex-wrap gap-3">
        <div className="min-w-[220px]">
          <Input
            label="Search"
            type="search"
            value={q}
            placeholder="Rule title or key"
            onChange={e => (setQ(e.target.value), setPage(1))}
          />
        </div>
        <div className="min-w-[170px]">
          <Select
            label="Category"
            value={category}
            onChange={e => (setCategory(e.target.value as RuleCategory | ''), setPage(1))}
            options={[
              { value: '', label: 'All categories' },
              ...RULE_CATEGORIES.map(c => ({ value: c, label: RULE_CATEGORY_LABEL[c] })),
            ]}
          />
        </div>
        <div className="min-w-[170px]">
          <Select
            label="Status"
            value={status}
            onChange={e => (setStatus(e.target.value as RuleStatus | ''), setPage(1))}
            options={[
              { value: '', label: 'Any status' },
              ...RULE_STATUSES.map(s => ({ value: s, label: RULE_STATUS_CHIP[s][0] })),
            ]}
          />
        </div>
      </div>
      <RuleLoad
        load={load}
        feature="Rule book"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: filtered ? 'Nothing here' : 'No rules yet',
          text: filtered ? 'No rule matches these filters.' : 'Write the first rule of your society.',
        }}
      >
        {data => (
          <>
            <Table cards caption="Rules" head={['Rule', 'Status', 'Published', 'Draft', 'Open violations']}>
              {data.items.map(r => {
                const open = r.published?.id ?? r.draft?.id;
                // A published rule with a newer draft reads as published, with a "Draft vN" tag beside it.
                const shown = r.published ? 'PUBLISHED' : r.latestStatus;
                const [label, tone] = RULE_STATUS_CHIP[shown] ?? [shown, 'neutral'];
                return (
                  <tr key={r.ruleKey} className={tr}>
                    <td data-label="Rule" className={td}>
                      {open ? (
                        <Link href={ruleHref(open)} className="block font-semibold text-navy">
                          {r.title}
                        </Link>
                      ) : (
                        <span className="block font-semibold">{r.title}</span>
                      )}
                      <span className="block text-[12.5px] text-muted">
                        {RULE_CATEGORY_LABEL[r.category] ?? r.category} · {r.ruleKey}
                        {r.isSystem ? ' · standard rule' : ''}
                      </span>
                    </td>
                    <td data-label="Status" className={td}>
                      <span className="flex flex-wrap gap-1">
                        <Chip tone={tone}>{label}</Chip>
                        {r.published && r.draft && <Chip tone="neutral">Draft v{r.draft.versionNo}</Chip>}
                      </span>
                    </td>
                    <td data-label="Published" className={td}>
                      {r.published
                        ? `Version ${r.published.versionNo}, from ${dayText(r.published.effectiveFrom)}`
                        : 'Not published'}
                    </td>
                    <td data-label="Draft" className={td}>
                      {r.draft ? (
                        <Link href={ruleHref(r.draft.id)} className="font-semibold text-navy underline">
                          Version {r.draft.versionNo}
                        </Link>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td data-label="Open violations" className={td}>
                      {r.openViolations > 0 ? (
                        <Link
                          href={`${VIOLATIONS_HREF}?ruleKey=${encodeURIComponent(r.ruleKey)}`}
                          className="font-semibold text-navy underline"
                        >
                          {r.openViolations}
                        </Link>
                      ) : (
                        '0'
                      )}
                    </td>
                  </tr>
                );
              })}
            </Table>
            <Pager
              page={page}
              totalPages={data.pagination?.totalPages ?? 1}
              onPage={setPage}
              label="Pages of rules"
            />
          </>
        )}
      </RuleLoad>
    </Page>
  );
}
