'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Page, PageHead } from '@/components/common/PageHead';
import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { MEMBER_CLASS_LABEL, routeId } from '../format';
import { useMemberEntry, useMemberRegister } from '../hooks';
import { NominationSets } from './NominationSets';
import { RegLoad, StatutoryNote } from './regShared';

const PATH = '/admin/registers/nominations';

function SetsDrawer({
  entryId,
  onClose,
  onChanged,
}: {
  entryId: number;
  onClose: () => void;
  onChanged: () => void;
}) {
  const load = useMemberEntry(entryId);
  const e = load.data;
  return (
    <Drawer
      open
      onClose={onClose}
      title={e ? `Nominations of ${e.memberName}` : 'Nominations'}
      description={e ? `Member no. ${e.registerNo} · ${e.unitLabel}` : undefined}
      footer={
        <div className="flex justify-end">
          <Link href={`/admin/registers/members/${entryId}`} className="text-[14px] font-semibold text-navy">
            Open the register entry
          </Link>
        </div>
      }
    >
      <RegLoad load={load} feature="Nominations" rows={2}>
        {d => <NominationSets entry={d} onChanged={onChanged} />}
      </RegLoad>
    </Drawer>
  );
}

/**
 * Registers › Nominations (spec 11.1): the active members who may nominate (ORDINARY and JOINT, BR-23-43) with their
 * nominee names; a row opens the member's sets (`?open=<entryId>`) to record a new set or revoke the active one.
 */
export function NominationsScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<number | null>(() => routeId(params.get('open') ?? ''));
  const load = useMemberRegister({
    status: 'ACTIVE',
    q: q.trim() || undefined,
    page,
    limit: 25,
    sortBy: 'registerNo',
    sortOrder: 'asc',
  });
  const open = (id: number | null) => {
    setOpenId(id);
    router.replace(id ? `${PATH}?open=${id}` : PATH);
  };

  return (
    <Page>
      <PageHead
        title="Nominations"
        sub="Who each member names to receive their shares and interest in the flat."
      />
      <StatutoryNote />
      <div className="mb-3 max-w-[280px]">
        <Input
          label="Search name or flat"
          type="search"
          value={q}
          placeholder="A-1203"
          onChange={e => (setQ(e.target.value), setPage(1))}
        />
      </div>
      <RegLoad
        load={load}
        feature="Nominations"
        isEmpty={d => d.items.every(m => m.memberClass === 'NOMINAL')}
        empty={{
          title: q.trim() ? 'Nothing here' : 'No members yet',
          text: q.trim()
            ? 'No member matches this search.'
            : 'Admit members in the register of members first.',
        }}
      >
        {data => (
          <>
            <Table
              cards
              caption="Members and their nominees"
              head={['No.', 'Member', 'Class', 'Nominees', '']}
            >
              {data.items
                .filter(m => m.memberClass !== 'NOMINAL')
                .map(m => (
                  <tr key={m.id} className={tr}>
                    <td data-label="No." className={td}>
                      {m.registerNo}
                    </td>
                    <td data-label="Member" className={td}>
                      <span className="block font-semibold">{m.memberName}</span>
                      <span className="block text-[12.5px] text-muted">{m.unitLabel}</span>
                    </td>
                    <td data-label="Class" className={td}>
                      {MEMBER_CLASS_LABEL[m.memberClass]}
                    </td>
                    <td data-label="Nominees" className={td}>
                      {m.nomineeNames.length ? (
                        m.nomineeNames.join(', ')
                      ) : (
                        <span className="text-muted">None</span>
                      )}
                    </td>
                    <td data-label="" className={td}>
                      <Button
                        size="xs"
                        variant="glass"
                        aria-label={`Nominations of ${m.memberName}`}
                        onClick={() => open(m.id)}
                      >
                        Open
                      </Button>
                    </td>
                  </tr>
                ))}
            </Table>
            <Pager
              page={page}
              totalPages={data.pagination?.totalPages ?? 1}
              onPage={setPage}
              label="Pages of members"
            />
          </>
        )}
      </RegLoad>
      {openId && <SetsDrawer entryId={openId} onClose={() => open(null)} onChanged={load.reload} />}
    </Page>
  );
}
