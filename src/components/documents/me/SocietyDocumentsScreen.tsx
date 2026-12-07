'use client';
import { useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Pager } from '@/components/visitors/common';
import { meDocumentsService } from '@/services/documents.library';
import { groupByFolder } from '@/services/documentsMappers';
import type { ResidentDocumentQuery } from '@/types/documents';
import { CATEGORY_LABEL } from '../format';
import { useSocietyDocuments } from '../hooks';
import { DocLoad, dayText, openDownload, useDocActions } from '../library/parts';

/** GET /me/society-documents query: `q` only from 2 characters (BR-23-7). */
export const societyDocumentsQuery = (q: string, page: number): ResidentDocumentQuery => {
  const t = q.trim();
  return { q: t.length >= 2 ? t.slice(0, 100) : undefined, page, limit: 50 };
};

/**
 * Resident app › Documents (spec 11.2, BR-23-15): the society's documents the resident may see (owners also see
 * owners-only folders), grouped by folder, newest first, with search and download of the current version.
 */
export function SocietyDocumentsScreen() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const load = useSocietyDocuments(societyDocumentsQuery(q, page));
  const act = useDocActions(() => undefined);
  const [busy, setBusy] = useState<number | null>(null);
  const download = async (id: number) => {
    setBusy(id);
    try {
      openDownload(await meDocumentsService.downloadUrl(id));
    } catch (e) {
      act.fail(e);
    } finally {
      setBusy(null);
    }
  };
  const searching = q.trim().length >= 2;
  return (
    <Page>
      <PageHead
        title="Society documents"
        sub="Bye-laws, notices, minutes and other papers the society shares."
      />
      <Input
        label="Search"
        type="search"
        value={q}
        maxLength={100}
        hint={q.trim().length === 1 ? 'Type at least 2 characters.' : undefined}
        onChange={e => (setQ(e.target.value), setPage(1))}
      />
      {act.banner}
      <DocLoad
        load={load}
        feature="Society documents"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: searching ? 'No documents match' : 'No documents yet',
          text: searching ? 'Try other words.' : 'Documents the society shares with you show here.',
        }}
      >
        {d => (
          <>
            {groupByFolder(d.items).map(g => (
              <Card key={g.folderId} title={g.folderName} className="mb-3">
                <ul className="divide-y divide-[var(--line)]" aria-label={g.folderName}>
                  {g.documents.map(doc => (
                    <li key={doc.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="text-[14.5px] font-semibold">{doc.title}</p>
                        <p className="text-[12.5px] text-muted">
                          {CATEGORY_LABEL[doc.category]}
                          {doc.financialYear ? ` · ${doc.financialYear}` : ''} · Updated{' '}
                          {dayText(doc.versionDate)}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="glass"
                        aria-label={`Download ${doc.title}`}
                        loading={busy === doc.id}
                        onClick={() => void download(doc.id)}
                      >
                        Download
                      </Button>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
            <Pager
              page={page}
              totalPages={d.pagination?.totalPages ?? 1}
              onPage={setPage}
              label="Pages of documents"
            />
          </>
        )}
      </DocLoad>
    </Page>
  );
}
