'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Page, PageHead } from '@/components/common/PageHead';
import { Segments } from '@/components/residents/common';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { financialYearOfIST } from '@/lib/indiaDate';
import { useLoad } from '@/hooks/useLoad';
import { inr } from '@/lib/money';
import { resolutionsService } from '@/services/governance.meetings';
import type { ResolutionKind, ResolutionListQuery, ResolutionStatus } from '@/types/governance';
import { LINKED_ENTITY_LABEL, RESOLUTION_KIND_LABEL, RESOLUTION_STATUS_CHIP, routeId } from '../format';
import { useResolutionList } from '../hooks';
import { fyLabel } from '../meetings/MeetingsScreen';
import { GovLoad, dateTime, meetingHref } from '../meetings/parts';
import { ResolutionDrawer } from './ResolutionDrawer';

type Seg = 'all' | ResolutionStatus;
const SEGMENTS: { key: Seg; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'PASSED', label: 'Passed' },
  { key: 'FAILED', label: 'Failed' },
  { key: 'WITHDRAWN', label: 'Withdrawn' },
];

/** 8.4 GET /resolutions query of the register filters. */
export function resolutionQuery(
  seg: Seg,
  kind: ResolutionKind | '',
  fy: string,
  q: string,
  page: number,
): ResolutionListQuery {
  return {
    status: seg === 'all' ? undefined : seg,
    kind: kind || undefined,
    financialYear: fy || undefined,
    q: q.trim() || undefined,
    page,
    limit: 20,
    sortBy: 'decidedAt',
    sortOrder: 'desc',
  };
}

/**
 * Governance › Resolutions (spec 11.1): the register across meetings with status, kind and financial year filters
 * and search; a row opens the drawer (edit before the lock, withdraw, link to an expense, purchase order or
 * collection). `?open=<id>` opens one (deep link `/resolutions/<id>`).
 */
export function ResolutionsScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const [seg, setSeg] = useState<Seg>('all');
  const [kind, setKind] = useState<ResolutionKind | ''>('');
  const [fy, setFy] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<number | null>(() => routeId(params.get('open') ?? ''));
  const load = useResolutionList(resolutionQuery(seg, kind, fy, q, page));
  // `?open=<id>` may name a resolution outside the current page or filters: fetch it alone (22.2 `GET /resolutions/:id`).
  const outside = load.data != null && openId != null && !load.data.items.some(r => r.id === openId);
  const single = useLoad(
    () => (outside && openId ? resolutionsService.detail(openId).catch(() => null) : Promise.resolve(null)),
    `res-${outside ? openId : 0}-${load.data ? 1 : 0}`,
  );
  const thisFy = financialYearOfIST();
  const open = (id: number | null) => {
    setOpenId(id);
    router.replace(id ? `/admin/governance/resolutions?open=${id}` : '/admin/governance/resolutions');
  };
  const filtered = seg !== 'all' || !!kind || !!fy || !!q.trim();

  return (
    <Page>
      <PageHead
        title="Resolutions"
        sub="Every resolution recorded at a meeting, with its votes, result and linked record."
      />
      <div className="mb-1 flex flex-wrap gap-3">
        <div className="min-w-[220px]">
          <Input
            label="Search"
            type="search"
            value={q}
            placeholder="Number or text"
            onChange={e => (setQ(e.target.value), setPage(1))}
          />
        </div>
        <div className="min-w-[160px]">
          <Select
            label="Kind"
            value={kind}
            onChange={e => (setKind(e.target.value as ResolutionKind | ''), setPage(1))}
            options={[
              { value: '', label: 'All kinds' },
              { value: 'ORDINARY', label: RESOLUTION_KIND_LABEL.ORDINARY },
              { value: 'SPECIAL', label: RESOLUTION_KIND_LABEL.SPECIAL },
            ]}
          />
        </div>
        <div className="min-w-[160px]">
          <Select
            label="Financial year"
            value={fy}
            onChange={e => (setFy(e.target.value), setPage(1))}
            options={[
              { value: '', label: 'All years' },
              ...[thisFy, thisFy - 1, thisFy - 2].map(y => ({ value: fyLabel(y), label: fyLabel(y) })),
            ]}
          />
        </div>
      </div>
      <Segments
        label="Resolution status"
        options={SEGMENTS}
        value={seg}
        onChange={k => (setSeg(k), setPage(1))}
      />
      <GovLoad
        load={load}
        feature="Resolutions register"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: filtered ? 'Nothing here' : 'No resolutions yet',
          text: filtered
            ? 'No resolution matches these filters.'
            : 'Resolutions are recorded while a meeting runs.',
        }}
      >
        {data => {
          const current =
            data.items.find(r => r.id === openId) ?? (single.data?.id === openId ? single.data : null);
          return (
            <>
              <Table
                cards
                caption="Resolutions"
                head={['Resolution', 'Meeting', 'Votes', 'Result', 'Linked']}
              >
                {data.items.map(r => {
                  const [sl, st] = RESOLUTION_STATUS_CHIP[r.status];
                  return (
                    <tr key={r.id} className={tr}>
                      <td data-label="Resolution" className={td}>
                        <button
                          type="button"
                          className="block text-left font-semibold text-navy"
                          onClick={() => open(r.id)}
                        >
                          {r.resolutionNo}
                        </button>
                        <span className="line-clamp-2 block text-[12.5px] text-muted">
                          {RESOLUTION_KIND_LABEL[r.resolutionKind]} · {r.text}
                        </span>
                      </td>
                      <td data-label="Meeting" className={td}>
                        <Link href={meetingHref(r.meetingId, 'resolutions')} className="text-navy">
                          {r.meetingNo ?? r.meetingTitle ?? `Meeting ${r.meetingId}`}
                        </Link>
                        <span className="block text-[12.5px] text-muted">{dateTime(r.decidedAt)}</span>
                      </td>
                      <td data-label="Votes" className={td}>
                        {r.votesFor} for · {r.votesAgainst} against · {r.votesAbstain} abstain
                      </td>
                      <td data-label="Result" className={td}>
                        <Chip tone={st}>{sl}</Chip>
                        {r.isLocked && <span className="block text-[12.5px] text-muted">Locked</span>}
                      </td>
                      <td data-label="Linked" className={td}>
                        {r.linkedEntityType
                          ? `${LINKED_ENTITY_LABEL[r.linkedEntityType]} #${r.linkedEntityId}${r.amountPaise != null ? ` · ${inr(r.amountPaise)}` : ''}`
                          : '-'}
                      </td>
                    </tr>
                  );
                })}
              </Table>
              <Pager
                page={page}
                totalPages={data.pagination?.totalPages ?? 1}
                onPage={setPage}
                label="Pages of resolutions"
              />
              <ResolutionDrawer
                resolution={current}
                onClose={() => open(null)}
                onChanged={() => (load.reload(), single.reload())}
              />
            </>
          );
        }}
      </GovLoad>
    </Page>
  );
}
