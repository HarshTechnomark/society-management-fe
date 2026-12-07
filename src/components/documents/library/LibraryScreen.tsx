'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Tabs } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { foldersService } from '@/services/documents.library';
import { daysBetween, flattenFolders, folderPath, societyToday } from '@/services/documentsMappers';
import {
  DOCUMENT_CATEGORIES,
  type DocumentCategory,
  type DocumentListItem,
  type DocumentListQuery,
  type DocumentStatus,
  type FolderNode,
} from '@/types/documents';
import {
  ACCESS_MODE_LABEL,
  CATEGORY_LABEL,
  DOCUMENT_STATUS_CHIP,
  expiryText,
  expiryTone,
  routeId,
} from '../format';
import { useDocumentList, useDocumentsCaps, useExpiring, useFolderTree } from '../hooks';
import { DocumentDrawer } from './DocumentDrawer';
import { UploadDrawer } from './DocumentForms';
import { FolderDialog, FolderTree, MAX_FOLDER_DEPTH } from './FolderTree';
import { StorageBar, StoragePanel } from './StoragePanel';
import { DocLoad, dateTime, dayText, useDocActions } from './parts';

export type LibraryTab = 'documents' | 'expiring' | 'storage';
const BASE = '/admin/documents/library';

export interface LibraryFilters {
  folderId: number | null;
  q: string;
  category: DocumentCategory | '';
  status: DocumentStatus;
  expiringInDays: number | null;
  page: number;
}

/** 8.4 GET /documents query of the screen filters: `q` only from 2 characters, plan-only filters only with the plan. */
export function libraryQuery(
  f: LibraryFilters,
  caps: { search: boolean; expiry: boolean },
): DocumentListQuery {
  const q = f.q.trim();
  const expiring = caps.expiry && f.expiringInDays ? f.expiringInDays : undefined;
  return {
    folderId: f.folderId ?? undefined,
    q: caps.search && q.length >= 2 ? q.slice(0, 100) : undefined,
    category: f.category || undefined,
    status: f.status === 'ACTIVE' ? undefined : f.status,
    expiringInDays: expiring,
    page: f.page,
    limit: 20,
    sortBy: expiring ? 'validUntil' : 'createdAt',
    sortOrder: expiring ? 'asc' : 'desc',
  };
}

const href = (p: Record<string, string | number | null | undefined>) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) if (v != null && v !== '') s.set(k, String(v));
  const q = s.toString();
  return q ? `${BASE}?${q}` : BASE;
};

function ExpiryCell({ d }: { d: DocumentListItem & { daysLeft?: number } }) {
  if (!d.validUntil) return <>-</>;
  const left = d.daysLeft ?? daysBetween(societyToday(), d.validUntil);
  return (
    <span className="flex flex-wrap items-center gap-1">
      {dayText(d.validUntil)}
      {d.status === 'ACTIVE' && left <= 60 && <Chip tone={expiryTone(left)}>{expiryText(left)}</Chip>}
    </span>
  );
}

/** Selected folder header: path, access, hold, and the folder actions the member may take. */
function FolderBar({
  roots,
  folder,
  onSelect,
  onChanged,
}: {
  roots: FolderNode[];
  folder: FolderNode;
  onSelect: (id: number | null) => void;
  onChanged: () => void;
}) {
  const caps = useDocumentsCaps();
  const act = useDocActions(onChanged);
  const [dialog, setDialog] = useState<'new' | 'edit' | 'delete' | 'hold' | 'release' | null>(null);
  const path = folderPath(roots, folder.id);
  const manage = folder.canManage;
  const done = () => (setDialog(null), onChanged());
  return (
    <div className="mb-3">
      {act.banner}
      {path.length > 1 && (
        <p className="text-[12.5px] text-muted" aria-label="Folder path">
          {path.map((p, i) => (
            <span key={p.id}>
              {i > 0 && ' / '}
              {i < path.length - 1 ? (
                <button type="button" className="underline" onClick={() => onSelect(p.id)}>
                  {p.name}
                </button>
              ) : (
                p.name
              )}
            </span>
          ))}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[18px] font-bold">{folder.name}</h2>
          <Chip tone="neutral">{ACCESS_MODE_LABEL[folder.accessMode]}</Chip>
          {folder.legalHold && <Chip tone="warn">Legal hold</Chip>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {caps.library.edit && manage && folder.depth + 1 < MAX_FOLDER_DEPTH && (
            <Button size="xs" variant="glass" onClick={() => setDialog('new')}>
              New subfolder
            </Button>
          )}
          {caps.library.edit && manage && (
            <Button size="xs" variant="glass" onClick={() => setDialog('edit')}>
              {folder.systemKey ? 'Change access' : 'Change'}
            </Button>
          )}
          {caps.library.delete &&
            manage &&
            !folder.systemKey &&
            !folder.legalHold &&
            folder.children.length === 0 && (
              <Button size="xs" variant="danger-soft" onClick={() => setDialog('delete')}>
                Delete
              </Button>
            )}
          {caps.library.hold && manage && !folder.legalHold && (
            <Button size="xs" variant="glass" onClick={() => setDialog('hold')}>
              Legal hold
            </Button>
          )}
          {caps.library.hold && manage && folder.legalHold && (
            <Button size="xs" variant="glass" onClick={() => setDialog('release')}>
              Release hold
            </Button>
          )}
        </div>
      </div>
      {folder.legalHold && folder.legalHoldReason && (
        <p className="mt-1 text-[13px] text-muted">
          Held {dateTime(folder.legalHoldAt)}: {folder.legalHoldReason}
        </p>
      )}
      {folder.description && <p className="mt-1 text-[13.5px]">{folder.description}</p>}
      {dialog === 'new' && (
        <FolderDialog roots={roots} parent={folder} onClose={() => setDialog(null)} onDone={done} />
      )}
      {dialog === 'edit' && (
        <FolderDialog roots={roots} folder={folder} onClose={() => setDialog(null)} onDone={done} />
      )}
      <Modal
        open={dialog === 'delete'}
        onClose={() => setDialog(null)}
        title={`Delete the folder ${folder.name}`}
        description="Only an empty folder can be deleted."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                setDialog(null);
                const ok = await act.run(
                  'delete',
                  () => foldersService.remove(folder.id, { version: folder.version }),
                  'Folder deleted.',
                );
                if (ok) onSelect(folder.parentId);
              }}
            >
              Delete folder
            </Button>
          </>
        }
      >
        <p className="text-[14px]">
          {folder.documentCount > 0
            ? `It still has ${folder.documentCount} active document(s). Move or archive them first.`
            : 'The folder has no active documents.'}
        </p>
      </Modal>
      <ConfirmReason
        open={dialog === 'hold'}
        title={`Put a legal hold on ${folder.name}`}
        description="Documents in it and its subfolders can no longer be archived, purged or moved out. You will be asked to confirm it is you."
        confirmLabel="Put on hold"
        variant="primary"
        minLength={10}
        maxLength={300}
        onCancel={() => setDialog(null)}
        onConfirm={async reason => {
          setDialog(null);
          await act.run('hold', () => foldersService.hold(folder.id, { reason }), 'Legal hold set.');
        }}
      />
      <ConfirmReason
        open={dialog === 'release'}
        title={`Release the legal hold on ${folder.name}`}
        description="You will be asked to confirm it is you."
        confirmLabel="Release hold"
        minLength={10}
        maxLength={300}
        onCancel={() => setDialog(null)}
        onConfirm={async reason => {
          setDialog(null);
          await act.run(
            'release',
            () => foldersService.release(folder.id, { reason }),
            'Legal hold released.',
          );
        }}
      />
    </div>
  );
}

function DocumentsTable({
  items,
  showFolder,
  onOpen,
}: {
  items: (DocumentListItem & { daysLeft?: number })[];
  showFolder: boolean;
  onOpen: (id: number) => void;
}) {
  const head = ['Document', 'Category', ...(showFolder ? ['Folder'] : []), 'Valid until', 'Updated'];
  return (
    <Table cards caption="Documents" head={head}>
      {items.map(d => {
        const [sl, st] = DOCUMENT_STATUS_CHIP[d.status];
        return (
          <tr key={d.id} className={tr}>
            <td data-label="Document" className={td}>
              <button
                type="button"
                className="text-left font-semibold text-navy"
                onClick={() => onOpen(d.id)}
              >
                {d.title}
              </button>
              <span className="mt-0.5 flex flex-wrap gap-1">
                {d.status !== 'ACTIVE' && <Chip tone={st}>{sl}</Chip>}
                {d.legalHold && <Chip tone="warn">Hold</Chip>}
                {d.versionCount > 1 && (
                  <Chip tone="neutral">v{d.currentVersion?.versionNo ?? d.versionCount}</Chip>
                )}
              </span>
            </td>
            <td data-label="Category" className={td}>
              {CATEGORY_LABEL[d.category]}
              {d.financialYear ? ` · ${d.financialYear}` : ''}
            </td>
            {showFolder && (
              <td data-label="Folder" className={td}>
                {d.folderName}
              </td>
            )}
            <td data-label="Valid until" className={td}>
              <ExpiryCell d={d} />
            </td>
            <td data-label="Updated" className={td}>
              {dateTime(d.updatedAt)}
            </td>
          </tr>
        );
      })}
    </Table>
  );
}

function ExpiringTab({ onOpen }: { onOpen: (id: number) => void }) {
  const [days, setDays] = useState(60);
  const [page, setPage] = useState(1);
  const load = useExpiring({ days, page, limit: 20 });
  return (
    <>
      <div className="max-w-xs">
        <Select
          label="Show documents expiring within"
          value={String(days)}
          onChange={e => (setDays(Number(e.target.value)), setPage(1))}
          options={[30, 60, 90, 180, 365].map(n => ({ value: String(n), label: `${n} days` }))}
        />
      </div>
      <DocLoad
        load={load}
        feature="Expiry tracking"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: 'Nothing expiring',
          text: 'Documents with a valid-until date in this window, or already past it, show here.',
        }}
      >
        {d => (
          <>
            <DocumentsTable items={d.items} showFolder onOpen={onOpen} />
            <Pager
              page={page}
              totalPages={d.pagination?.totalPages ?? 1}
              onPage={setPage}
              label="Pages of expiring documents"
            />
          </>
        )}
      </DocLoad>
    </>
  );
}

/**
 * Documents › Library (spec 11.1): folder tree on the left (desktop) or a folder sheet (phone); the document list with
 * search, category, status and expiry filters; upload drawer; document drawer (versions, access log, archive, legal
 * hold); folder create / change / delete / hold; storage bar; expiring tab. Reads `?documentId=`, `?folderId=`,
 * `?tab=expiring|storage` (deep links of BE README 3.7).
 */
export function LibraryScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const caps = useDocumentsCaps();
  const askedTab = params.get('tab');
  const [tab, setTab] = useState<LibraryTab>(
    askedTab === 'expiring' || askedTab === 'storage' ? askedTab : 'documents',
  );
  const [filters, setFilters] = useState<LibraryFilters>({
    folderId: routeId(params.get('folderId') ?? ''),
    q: '',
    category: '',
    status: 'ACTIVE',
    expiringInDays: null,
    page: 1,
  });
  const [openId, setOpenId] = useState<number | null>(() => routeId(params.get('documentId') ?? ''));
  const [upload, setUpload] = useState(false);
  const [newFolder, setNewFolder] = useState(false);
  const [sheet, setSheet] = useState(false);
  const tree = useFolderTree();
  const list = useDocumentList(libraryQuery(filters, caps.library));
  const roots = tree.data ?? [];
  const folder = filters.folderId
    ? (flattenFolders(roots).find(f => f.id === filters.folderId) ?? null)
    : null;

  const go = (next: { tab?: LibraryTab; folderId?: number | null; documentId?: number | null }) => {
    const t = next.tab ?? tab;
    const fid = next.folderId !== undefined ? next.folderId : filters.folderId;
    const did = next.documentId !== undefined ? next.documentId : openId;
    router.replace(
      href({ tab: t === 'documents' ? null : t, folderId: t === 'documents' ? fid : null, documentId: did }),
    );
  };
  const set = (p: Partial<LibraryFilters>) => setFilters(f => ({ ...f, page: 1, ...p }));
  const selectFolder = (id: number | null) => {
    set({ folderId: id });
    setSheet(false);
    go({ folderId: id });
  };
  const open = (id: number | null) => {
    setOpenId(id);
    go({ documentId: id });
  };
  const showTab = (k: LibraryTab) => {
    setTab(k);
    go({ tab: k });
  };
  const changed = () => (tree.reload(), list.reload());
  const tabs: { key: LibraryTab; label: string }[] = [
    { key: 'documents', label: 'Documents' },
    ...(caps.library.expiry ? [{ key: 'expiring' as const, label: 'Expiring' }] : []),
    ...(caps.library.storage ? [{ key: 'storage' as const, label: 'Storage' }] : []),
  ];
  const current = tabs.some(t => t.key === tab) ? tab : 'documents';
  const treeView = <FolderTree roots={roots} selected={filters.folderId} onSelect={selectFolder} />;

  return (
    <Page>
      <PageHead
        title="Library"
        sub="Bye-laws, minutes, policies, certificates and every other society document, by folder."
        actions={
          <>
            {caps.library.edit && (
              <Button size="sm" variant="glass" onClick={() => setNewFolder(true)}>
                New folder
              </Button>
            )}
            {caps.library.upload && (
              <Button size="sm" onClick={() => setUpload(true)}>
                Upload
              </Button>
            )}
          </>
        }
      />
      {caps.library.storage && current !== 'storage' && <StorageBar onOpen={() => showTab('storage')} />}
      {tabs.length > 1 && <Tabs label="Library" tabs={tabs} value={current} onChange={showTab} />}
      {current === 'storage' && <StoragePanel />}
      {current === 'expiring' && <ExpiringTab onOpen={open} />}
      {current === 'documents' && (
        <div className="grid gap-4 md:grid-cols-[240px_1fr]">
          <aside className="max-md:hidden" data-testid="folder-column">
            <Card>
              <DocLoad load={tree} feature="Library" rows={4}>
                {() => treeView}
              </DocLoad>
            </Card>
          </aside>
          <div className="min-w-0">
            <div className="mb-3 md:hidden">
              <Button size="sm" variant="glass" onClick={() => setSheet(true)}>
                {folder ? `Folder: ${folder.name}` : 'Choose a folder'}
              </Button>
            </div>
            {folder && (
              <FolderBar roots={roots} folder={folder} onSelect={selectFolder} onChanged={changed} />
            )}
            <div className="grid gap-x-3 sm:grid-cols-2 lg:grid-cols-4">
              {caps.library.search && (
                <Input
                  label="Search"
                  type="search"
                  value={filters.q}
                  maxLength={100}
                  hint={filters.q.trim().length === 1 ? 'Type at least 2 characters.' : undefined}
                  onChange={e => set({ q: e.target.value })}
                />
              )}
              <Select
                label="Category"
                value={filters.category}
                onChange={e => set({ category: e.target.value as DocumentCategory | '' })}
                options={[
                  { value: '', label: 'All categories' },
                  ...DOCUMENT_CATEGORIES.map(c => ({ value: c, label: CATEGORY_LABEL[c] })),
                ]}
              />
              <Select
                label="Status"
                value={filters.status}
                onChange={e => set({ status: e.target.value as DocumentStatus })}
                options={[
                  { value: 'ACTIVE', label: 'Active' },
                  { value: 'ARCHIVED', label: 'Archived' },
                  ...(caps.library.edit ? [{ value: 'PURGED', label: 'Purged' }] : []),
                ]}
              />
              {caps.library.expiry && (
                <Select
                  label="Expiry"
                  value={filters.expiringInDays ? String(filters.expiringInDays) : ''}
                  onChange={e => set({ expiringInDays: Number(e.target.value) || null })}
                  options={[
                    { value: '', label: 'Any' },
                    ...[30, 60, 90].map(n => ({ value: String(n), label: `Expiring in ${n} days` })),
                  ]}
                />
              )}
            </div>
            <DocLoad
              load={list}
              feature="Library"
              isEmpty={d => d.items.length === 0}
              empty={{
                title: filters.q.trim().length >= 2 ? 'No documents match' : 'No documents here',
                text: caps.library.upload ? 'Upload a document to start.' : undefined,
              }}
            >
              {d => (
                <>
                  <DocumentsTable items={d.items} showFolder={!folder} onOpen={open} />
                  <Pager
                    page={filters.page}
                    totalPages={d.pagination?.totalPages ?? 1}
                    onPage={p => setFilters(f => ({ ...f, page: p }))}
                    label="Pages of documents"
                  />
                </>
              )}
            </DocLoad>
          </div>
        </div>
      )}
      <Drawer open={sheet} onClose={() => setSheet(false)} title="Folders">
        <DocLoad load={tree} feature="Library" rows={4}>
          {() => treeView}
        </DocLoad>
      </Drawer>
      <DocumentDrawer id={openId} folders={roots} onClose={() => open(null)} onChanged={changed} />
      {upload && (
        <UploadDrawer
          folders={roots}
          folderId={filters.folderId}
          onClose={() => setUpload(false)}
          onDone={id => (setUpload(false), changed(), open(id))}
        />
      )}
      {newFolder && (
        <FolderDialog
          roots={roots}
          parent={null}
          onClose={() => setNewFolder(false)}
          onDone={() => (setNewFolder(false), tree.reload())}
        />
      )}
    </Page>
  );
}
