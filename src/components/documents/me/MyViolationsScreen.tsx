'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Chip } from '@/components/ui/Chip';
import { Pager } from '@/components/visitors/common';
import { inr } from '@/lib/money';
import { VIOLATION_STATUS_CHIP } from '../format';
import { useMyViolations } from '../hooks';
import { RuleLoad, dayText, myViolationHref } from '../rules/parts';

/**
 * Resident app › My violations (spec 11.2, 8.9): notices, warnings and fines of my flats, newest first, with what
 * is asked of me (reply by, appeal until). Never shows who reported it (BR-23-60).
 */
export function MyViolationsScreen() {
  const [page, setPage] = useState(1);
  const load = useMyViolations({ page, limit: 20 });
  return (
    <Page>
      <PageHead
        title="My violations"
        sub="Notices, warnings and fines for your flat. You can reply to a notice and appeal a fine."
      />
      <RuleLoad
        load={load}
        feature="My violations"
        isEmpty={d => d.items.length === 0}
        empty={{ title: 'Nothing here', text: 'Your flat has no notices or fines.' }}
      >
        {data => (
          <Card>
            <ul aria-label="Violations" className="-mx-3 divide-y divide-black/5">
              {data.items.map(v => {
                const [label, tone] = VIOLATION_STATUS_CHIP[v.status] ?? [v.status, 'neutral'];
                return (
                  <li key={v.id}>
                    <Link
                      href={myViolationHref(v.id)}
                      className="flex flex-col gap-1 rounded-[14px] px-3 py-3 hover:bg-black/[0.03]"
                    >
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold">{v.rule.title}</span>
                        <Chip tone={tone}>{label}</Chip>
                      </span>
                      <span className="text-[13px] text-muted">
                        {v.unitLabel} · {dayText(v.occurredOn)}
                        {v.finePaise != null ? ` · fine ${inr(v.finePaise)}` : ''}
                      </span>
                      {v.canRespond && v.responseDueOn && (
                        <span className="text-[13px] font-semibold text-[#6f4200]">
                          Reply by {dayText(v.responseDueOn)}
                        </span>
                      )}
                      {v.canAppeal && v.appealUntil && (
                        <span className="text-[13px] font-semibold text-[#6f4200]">
                          You can appeal until {dayText(v.appealUntil)}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
            <Pager
              page={page}
              totalPages={data.pagination?.totalPages ?? 1}
              onPage={setPage}
              label="Pages of violations"
            />
          </Card>
        )}
      </RuleLoad>
    </Page>
  );
}
