'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Page, PageHead } from '@/components/common/PageHead';
import { Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { todayIST } from '@/lib/indiaDate';
import { inr } from '@/lib/money';
import {
  MEMBER_CLASSES,
  type MemberClass,
  type MemberEntryStatus,
  type MemberEntryView,
  type MemberListQuery,
} from '@/types/documents';
import { CESSATION_LABEL, MEMBER_CLASS_LABEL, MEMBER_STATUS_CHIP, routeId, shareRange } from '../format';
import { useDocumentsCaps, useMemberRegister } from '../hooks';
import { AdmitMemberDialog } from './AdmitMemberDialog';
import { CeaseDialog } from './CeaseDialog';
import { ImportMembersDialog } from './ImportMembersDialog';
import { ExportRegisterDialog, ExportStatus } from './RegisterExport';
import { RegLoad, StatutoryNote, dayText } from './regShared';

type Seg = 'ACTIVE' | 'CEASED' | 'all';
const SEGMENTS: { key: Seg; label: string }[] = [
  { key: 'ACTIVE', label: 'Active' },
  { key: 'CEASED', label: 'Ceased' },
  { key: 'all', label: 'All' },
];

/**
 * 8.6 `GET /registers/members` query of the screen's filters. With an "as on" date the register shows as it stood
 * that day (BR-23-36), so the status filter is left to the date.
 */
export function memberQuery(
  seg: Seg,
  memberClass: MemberClass | '',
  q: string,
  asOn: string,
  page: number,
): MemberListQuery {
  return {
    status: asOn || seg === 'all' ? undefined : (seg as MemberEntryStatus),
    memberClass: memberClass || undefined,
    asOn: asOn || undefined,
    q: q.trim() || undefined,
    page,
    limit: 25,
    sortBy: 'registerNo',
    sortOrder: 'asc',
  };
}

const PATH = '/admin/registers/members';

/**
 * Registers › Members (spec 11.1): the register of members in the Form I layout with an "as on" date; admit,
 * cease (with promote, step-up) and import (dry run, step-up) with `documents.registers.edit`; export (step-up)
 * with `documents.registers.export`. There is no list of exports: the one started here (or opened from the
 * `registers.export_ready` link) shows its status from `?export=<exportId>`.
 */
export function MemberRegisterScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const caps = useDocumentsCaps();
  const [seg, setSeg] = useState<Seg>('ACTIVE');
  const [memberClass, setMemberClass] = useState<MemberClass | ''>('');
  const [q, setQ] = useState('');
  const [asOn, setAsOn] = useState('');
  const [page, setPage] = useState(1);
  const [exportId, setExportId] = useState<number | null>(() => routeId(params.get('export') ?? ''));
  const [dialog, setDialog] = useState<'admit' | 'import' | 'export' | null>(null);
  const [ceasing, setCeasing] = useState<MemberEntryView | null>(null);
  const load = useMemberRegister(memberQuery(seg, memberClass, q, asOn, page));
  const showExport = (id: number | null) => {
    setExportId(id);
    router.replace(id ? `${PATH}?export=${id}` : PATH);
  };
  const filtered = seg !== 'ACTIVE' || !!memberClass || !!q.trim() || !!asOn;
  const can = caps.registers;

  return (
    <Page>
      <PageHead
        title="Register of members"
        sub="The statutory register: one entry per member per flat, never deleted."
        actions={
          <>
            {can.export && (
              <Button variant="glass" onClick={() => setDialog('export')}>
                Export
              </Button>
            )}
            {can.edit && (
              <Button variant="glass" onClick={() => setDialog('import')}>
                Import
              </Button>
            )}
            {can.edit && <Button onClick={() => setDialog('admit')}>Admit member</Button>}
          </>
        }
      />
      <StatutoryNote />
      {exportId && <ExportStatus exportId={exportId} onDismiss={() => showExport(null)} />}
      <div className="mb-1 flex flex-wrap gap-3">
        <div className="min-w-[200px]">
          <Input
            label="Search name or flat"
            type="search"
            value={q}
            placeholder="A-1203"
            onChange={e => (setQ(e.target.value), setPage(1))}
          />
        </div>
        <div className="min-w-[160px]">
          <Select
            label="Class"
            value={memberClass}
            onChange={e => (setMemberClass(e.target.value as MemberClass | ''), setPage(1))}
            options={[
              { value: '', label: 'All classes' },
              ...MEMBER_CLASSES.map(c => ({ value: c, label: MEMBER_CLASS_LABEL[c] })),
            ]}
          />
        </div>
        <div className="min-w-[160px]">
          <Input
            label="As on"
            type="date"
            max={todayIST()}
            value={asOn}
            onChange={e => (setAsOn(e.target.value), setPage(1))}
          />
        </div>
      </div>
      {asOn ? (
        <p className="mb-3 text-[13px] text-muted">
          Members on {dayText(asOn)}.{' '}
          <button type="button" className="font-semibold text-navy underline" onClick={() => setAsOn('')}>
            Show today
          </button>
        </p>
      ) : (
        <Segments
          label="Entry status"
          options={SEGMENTS}
          value={seg}
          onChange={k => (setSeg(k), setPage(1))}
        />
      )}
      <RegLoad
        load={load}
        feature="Register of members"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: filtered ? 'Nothing here' : 'No members in the register yet',
          text: filtered
            ? 'No entry matches these filters.'
            : 'Admit the members of each flat, or import the register you keep today.',
        }}
      >
        {data => (
          <>
            <Table
              cards
              caption="Register of members"
              head={['No.', 'Member', 'Class', 'Admitted', 'Shares', 'Nominees', 'Status', '']}
            >
              {data.items.map(m => {
                const [sl, st] = MEMBER_STATUS_CHIP[m.status];
                return (
                  <tr key={m.id} className={tr}>
                    <td data-label="No." className={td}>
                      {m.registerNo}
                    </td>
                    <td data-label="Member" className={td}>
                      <Link href={`${PATH}/${m.id}`} className="block font-semibold text-navy">
                        {m.memberName}
                      </Link>
                      <span className="block text-[12.5px] text-muted">
                        {m.unitLabel}
                        {m.occupation ? ` · ${m.occupation}` : ''}
                      </span>
                    </td>
                    <td data-label="Class" className={td}>
                      {MEMBER_CLASS_LABEL[m.memberClass]}
                    </td>
                    <td data-label="Admitted" className={td}>
                      {dayText(m.admissionDate)}
                    </td>
                    <td data-label="Shares" className={td}>
                      {m.sharesHeld > 0 ? (
                        <>
                          {m.sharesHeld}
                          <span className="block text-[12.5px] text-muted">
                            {shareRange(m.shareNoFrom, m.shareNoTo)} · {inr(m.amountPaidPaise)}
                          </span>
                        </>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td data-label="Nominees" className={td}>
                      {m.nomineeNames.length ? m.nomineeNames.join(', ') : '-'}
                    </td>
                    <td data-label="Status" className={td}>
                      <Chip tone={st}>{sl}</Chip>
                      {m.ceasedOn && (
                        <span className="block text-[12.5px] text-muted">
                          {dayText(m.ceasedOn)}
                          {m.cessationReason ? ` · ${CESSATION_LABEL[m.cessationReason]}` : ''}
                        </span>
                      )}
                    </td>
                    <td data-label="" className={td}>
                      {can.edit && m.status === 'ACTIVE' && (
                        <Button
                          size="xs"
                          variant="danger-soft"
                          aria-label={`Cease ${m.memberName}`}
                          onClick={() => setCeasing(m)}
                        >
                          Cease
                        </Button>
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
              label="Pages of the register"
            />
          </>
        )}
      </RegLoad>
      {dialog === 'admit' && (
        <AdmitMemberDialog onClose={() => setDialog(null)} onDone={() => (setDialog(null), load.reload())} />
      )}
      {dialog === 'import' && (
        <ImportMembersDialog
          onClose={() => setDialog(null)}
          onDone={() => (setDialog(null), load.reload())}
        />
      )}
      {dialog === 'export' && (
        <ExportRegisterDialog
          asOn={asOn || undefined}
          onClose={() => setDialog(null)}
          onStarted={id => {
            setDialog(null);
            if (id) showExport(id);
          }}
        />
      )}
      {ceasing && (
        <CeaseDialog
          entry={ceasing}
          onClose={() => setCeasing(null)}
          onDone={() => (setCeasing(null), load.reload())}
        />
      )}
    </Page>
  );
}
