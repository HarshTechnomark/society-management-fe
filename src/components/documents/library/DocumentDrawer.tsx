'use client';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { KV, Section } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { documentsService } from '@/services/documents.library';
import { daysBetween, societyToday } from '@/services/documentsMappers';
import type { DocumentDetail, FolderNode } from '@/types/documents';
import {
  CATEGORY_LABEL,
  DOCUMENT_STATUS_CHIP,
  RETENTION_LABEL,
  expiryText,
  expiryTone,
  fileSize,
  validityText,
} from '../format';
import { useAccessLog, useDocumentDetail, useDocumentsCaps } from '../hooks';
import { AddVersionDialog, EditDocumentDialog } from './DocumentForms';
import { DocLoad, dateTime, dayText, openDownload, useDocActions } from './parts';

type Dialog = 'edit' | 'version' | 'archive' | 'hold' | 'release' | null;

/** Who saw the document (audit rows of downloads, newest first). */
/** The default note of a restore ("Restored version 1") repeats the "Restored from version 1" line. */
const isRestoreNote = (note: string) => /^restored (from )?version \d+\.?$/i.test(note.trim());

function AccessLog({ id }: { id: number }) {
  const [page, setPage] = useState(1);
  const load = useAccessLog(id, { page, limit: 20 });
  return (
    <DocLoad
      load={load}
      feature="Access log"
      rows={2}
      isEmpty={d => d.items.length === 0}
      empty={{ title: 'Nobody has opened it yet' }}
    >
      {d => (
        <>
          <ul aria-label="Access log" className="divide-y divide-[var(--line)] text-[13.5px]">
            {d.items.map((r, i) => (
              <li key={`${r.at}-${i}`} className="flex flex-wrap justify-between gap-2 py-1.5">
                <span>
                  {r.userName ?? 'Someone'}{' '}
                  <span className="text-muted">
                    ({r.viewerClass === 'RESIDENT' ? 'resident' : 'staff'}, version {r.versionNo})
                  </span>
                </span>
                <span className="text-muted">{dateTime(r.at)}</span>
              </li>
            ))}
          </ul>
          {(d.pagination?.totalPages ?? 1) > page && (
            <Button size="xs" variant="ghost" onClick={() => setPage(page + 1)}>
              Older
            </Button>
          )}
        </>
      )}
    </DocLoad>
  );
}

/** The drawer body for a loaded document. */
function DocumentBody({
  d,
  folders,
  reload,
  onChanged,
}: {
  d: DocumentDetail;
  folders: FolderNode[];
  reload: () => void;
  onChanged: () => void;
}) {
  const caps = useDocumentsCaps();
  const refresh = () => (reload(), onChanged());
  const act = useDocActions(refresh);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [showLog, setShowLog] = useState(false);
  const [sl, st] = DOCUMENT_STATUS_CHIP[d.status];
  const active = d.status === 'ACTIVE';
  const held = d.legalHold || !!d.heldByFolder;
  const daysLeft = d.validUntil ? daysBetween(societyToday(), d.validUntil) : null;
  const done = () => (setDialog(null), refresh());
  const [dl, setDl] = useState<string | null>(null);
  // A download writes an access log row (BR-23-8) and changes nothing else: no reload.
  const download = async (versionNo?: number) => {
    setDl(`dl-${versionNo ?? 'current'}`);
    try {
      openDownload(
        await documentsService.downloadUrl(d.id, {
          ...(versionNo ? { versionNo } : {}),
          disposition: 'attachment',
        }),
      );
    } catch (e) {
      act.fail(e);
    } finally {
      setDl(null);
    }
  };

  return (
    <>
      {act.banner}
      <div className="mb-3 flex flex-wrap gap-2">
        <Chip tone={st}>{sl}</Chip>
        {d.legalHold && <Chip tone="warn">Legal hold</Chip>}
        {!d.legalHold && d.heldByFolder && <Chip tone="warn">Held by folder {d.heldByFolder.name}</Chip>}
        {d.sourceManaged && <Chip tone="info">Kept by another module</Chip>}
        {caps.library.expiry && daysLeft != null && active && (
          <Chip tone={expiryTone(daysLeft)}>{expiryText(daysLeft)}</Chip>
        )}
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {d.status !== 'PURGED' && (
          <Button size="sm" loading={dl === 'dl-current'} onClick={() => void download()}>
            Download
          </Button>
        )}
        {caps.library.edit && d.status !== 'PURGED' && (
          <Button size="sm" variant="glass" onClick={() => setDialog('edit')}>
            Edit
          </Button>
        )}
        {caps.library.addVersion && active && (
          <Button size="sm" variant="glass" onClick={() => setDialog('version')}>
            Add version
          </Button>
        )}
        {caps.library.edit && d.status === 'ARCHIVED' && (
          <Button
            size="sm"
            variant="glass"
            loading={act.busy === 'unarchive'}
            onClick={() =>
              act.run(
                'unarchive',
                () => documentsService.unarchive(d.id, { version: d.version }),
                'Document restored to the library.',
              )
            }
          >
            Unarchive
          </Button>
        )}
        {caps.library.delete && active && !held && !d.sourceManaged && (
          <Button size="sm" variant="danger-soft" onClick={() => setDialog('archive')}>
            Archive
          </Button>
        )}
        {caps.library.hold && d.status !== 'PURGED' && !d.legalHold && (
          <Button size="sm" variant="glass" onClick={() => setDialog('hold')}>
            Legal hold
          </Button>
        )}
        {caps.library.hold && d.legalHold && (
          <Button size="sm" variant="glass" onClick={() => setDialog('release')}>
            Release hold
          </Button>
        )}
      </div>
      {d.status === 'ARCHIVED' && d.archiveReason && (
        <div className="mb-3">
          <Alert tone="info">
            Archived {dateTime(d.archivedAt)}: {d.archiveReason}
          </Alert>
        </div>
      )}
      {d.status === 'PURGED' && (
        <div className="mb-3">
          <Alert tone="bad">Purged {dateTime(d.purgedAt)}. The files are gone; this record stays.</Alert>
        </div>
      )}
      {d.legalHold && d.legalHoldReason && (
        <div className="mb-3">
          <Alert tone="warn">
            Legal hold{d.legalHoldBy ? ` by ${d.legalHoldBy.name}` : ''} {dateTime(d.legalHoldAt)}:{' '}
            {d.legalHoldReason}
          </Alert>
        </div>
      )}
      <dl className="mb-4">
        <KV label="Folder">{d.folderName}</KV>
        <KV label="Category">{CATEGORY_LABEL[d.category]}</KV>
        {d.documentNo && <KV label="Number">{d.documentNo}</KV>}
        {d.financialYear && <KV label="Financial year">{d.financialYear}</KV>}
        {(d.validFrom || d.validUntil) && (
          <KV label="Valid">{validityText(d.validFrom, d.validUntil, dayText)}</KV>
        )}
        {d.tags.length > 0 && <KV label="Tags">{d.tags.join(', ')}</KV>}
        <KV label="Kept">
          {RETENTION_LABEL[d.retentionClass]}
          {d.retainUntil ? ` (until ${dayText(d.retainUntil)})` : ''}
        </KV>
        <KV label="Added">
          {dateTime(d.createdAt)}
          {d.createdBy ? ` by ${d.createdBy.name}` : ''}
        </KV>
      </dl>
      {d.description && <p className="mb-4 whitespace-pre-line text-[14px]">{d.description}</p>}
      {caps.library.versions && (
        <Section title={`Versions (${d.versionCount})`}>
          <ul aria-label="Versions" className="divide-y divide-[var(--line)]">
            {d.versions.map(v => (
              <li key={v.versionNo} className="flex flex-wrap items-start justify-between gap-2 py-2">
                <div className="min-w-0 text-[14px]">
                  <p className="font-semibold">
                    Version {v.versionNo}
                    {v.isCurrent && (
                      <Chip tone="ok" className="ml-2">
                        Current
                      </Chip>
                    )}
                  </p>
                  <p className="truncate text-[13px] text-muted">
                    {v.fileName} · {fileSize(v.sizeBytes)} · {dateTime(v.createdAt)}
                    {v.createdBy ? ` · ${v.createdBy.name}` : ''}
                  </p>
                  {v.restoredFromVersionNo && (
                    <p className="text-[13px] text-muted">Restored from version {v.restoredFromVersionNo}</p>
                  )}
                  {v.changeNote && !(v.restoredFromVersionNo && isRestoreNote(v.changeNote)) && (
                    <p className="text-[13px]">{v.changeNote}</p>
                  )}
                </div>
                <div className="flex gap-1">
                  {!v.purged && d.status !== 'PURGED' && (
                    <Button
                      size="xs"
                      variant="ghost"
                      aria-label={`Download version ${v.versionNo}`}
                      loading={dl === `dl-${v.versionNo}`}
                      onClick={() => void download(v.versionNo)}
                    >
                      Download
                    </Button>
                  )}
                  {caps.library.edit && active && !v.isCurrent && !v.purged && (
                    <Button
                      size="xs"
                      variant="glass"
                      aria-label={`Restore version ${v.versionNo}`}
                      loading={act.busy === `restore-${v.versionNo}`}
                      onClick={() =>
                        act.run(
                          `restore-${v.versionNo}`,
                          () =>
                            documentsService.restore(d.id, v.versionNo, {
                              version: d.version,
                              changeNote: `Restored version ${v.versionNo}`,
                            }),
                          `Version ${v.versionNo} restored as a new version.`,
                        )
                      }
                    >
                      Restore
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {caps.library.accessLog && (
        <Section
          title="Access log"
          action={
            <Button size="xs" variant="ghost" onClick={() => setShowLog(!showLog)}>
              {showLog ? 'Hide' : 'Show'}
            </Button>
          }
        >
          {showLog && <AccessLog id={d.id} />}
        </Section>
      )}
      {dialog === 'edit' && (
        <EditDocumentDialog doc={d} folders={folders} onClose={() => setDialog(null)} onDone={done} />
      )}
      {dialog === 'version' && <AddVersionDialog doc={d} onClose={() => setDialog(null)} onDone={done} />}
      <ConfirmReason
        open={dialog === 'archive'}
        title="Archive this document"
        description="Archived documents leave the library and residents no longer see them. You can unarchive later."
        confirmLabel="Archive"
        minLength={5}
        maxLength={300}
        onCancel={() => setDialog(null)}
        onConfirm={async reason => {
          setDialog(null);
          await act.run(
            'archive',
            () => documentsService.archive(d.id, { version: d.version, reason }),
            'Document archived.',
          );
        }}
      />
      <ConfirmReason
        open={dialog === 'hold'}
        title="Put a legal hold on this document"
        description="While held it cannot be archived or purged. You will be asked to confirm it is you."
        confirmLabel="Put on hold"
        variant="primary"
        minLength={10}
        maxLength={300}
        onCancel={() => setDialog(null)}
        onConfirm={async reason => {
          setDialog(null);
          await act.run('hold', () => documentsService.hold(d.id, { reason }), 'Legal hold set.');
        }}
      />
      <ConfirmReason
        open={dialog === 'release'}
        title="Release the legal hold"
        description="You will be asked to confirm it is you."
        confirmLabel="Release hold"
        minLength={10}
        maxLength={300}
        onCancel={() => setDialog(null)}
        onConfirm={async reason => {
          setDialog(null);
          await act.run('release', () => documentsService.release(d.id, { reason }), 'Legal hold released.');
        }}
      />
    </>
  );
}

/**
 * Document drawer (spec 11.1): status, hold and expiry chips, metadata, versions with download and restore
 * (BR-23-6), access log, edit, add version, archive / unarchive (BR-23-9) and legal hold with step-up (BR-23-11).
 */
export function DocumentDrawer({
  id,
  folders,
  onClose,
  onChanged,
}: {
  id: number | null;
  folders: FolderNode[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const load = useDocumentDetail(id);
  if (!id) return null;
  return (
    <Drawer open onClose={onClose} title={load.data?.title ?? 'Document'} size={640}>
      <DocLoad load={load} feature="Documents" rows={4}>
        {d => <DocumentBody d={d} folders={folders} reload={load.reload} onChanged={onChanged} />}
      </DocLoad>
    </Drawer>
  );
}
