'use client';
import { useState } from 'react';
import { FileField, FormDialog, useUploadsPending } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { documentsService } from '@/services/documents.library';
import { flattenFolders } from '@/services/documentsMappers';
import {
  DOCUMENT_CATEGORIES,
  type DocumentCategory,
  type DocumentDetail,
  type FolderNode,
} from '@/types/documents';
import {
  CATEGORY_LABEL,
  DOCUMENT_MAX_BYTES,
  documentsError,
  fieldErrorsOf,
  needsFinancialYear,
  needsValidity,
} from '../format';
import { useDocumentsCaps } from '../hooks';
import {
  DOCUMENT_ACCEPT,
  documentErrors,
  documentInput,
  documentPatch,
  emptyDocumentForm,
  formOfDocument,
  validityErrors,
  type DocumentForm,
} from './documentForm';

/** The metadata fields shared by the upload drawer and the edit dialog. */
function DocumentFields({
  f,
  set,
  errors,
  folders,
  sourceManaged = false,
  showFolder = true,
}: {
  f: DocumentForm;
  set: <K extends keyof DocumentForm>(k: K, v: DocumentForm[K]) => void;
  errors: Record<string, string>;
  folders: FolderNode[];
  sourceManaged?: boolean;
  showFolder?: boolean;
}) {
  const caps = useDocumentsCaps();
  const expiry = caps.library.editValidity;
  const cat = f.category || null;
  return (
    <>
      {showFolder && (
        <Select
          label="Folder"
          required
          value={f.folderId ? String(f.folderId) : ''}
          disabled={sourceManaged}
          error={errors.folderId}
          onChange={e => set('folderId', Number(e.target.value) || null)}
          options={[
            { value: '', label: 'Choose a folder' },
            ...flattenFolders(folders).map(x => ({
              value: String(x.id),
              label: `${'· '.repeat(x.depth)}${x.name}`,
            })),
          ]}
        />
      )}
      <Input
        label="Title"
        required
        maxLength={200}
        value={f.title}
        error={errors.title}
        onChange={e => set('title', e.target.value)}
      />
      <Select
        label="Category"
        required
        value={f.category}
        disabled={sourceManaged}
        error={errors.category}
        onChange={e => set('category', e.target.value as DocumentCategory)}
        options={[
          { value: '', label: 'Choose a category' },
          ...DOCUMENT_CATEGORIES.map(c => ({ value: c, label: CATEGORY_LABEL[c] })),
        ]}
      />
      {caps.library.tags && (
        <Input
          label="Tags (optional)"
          value={f.tags}
          error={errors.tags}
          hint="Separate with commas, up to 10. For example: insurance, fire"
          onChange={e => set('tags', e.target.value)}
        />
      )}
      {!sourceManaged && (
        <>
          <Input
            label="Document number (optional)"
            maxLength={60}
            value={f.documentNo}
            error={errors.documentNo}
            hint="Policy, licence or reference number."
            onChange={e => set('documentNo', e.target.value)}
          />
          <Input
            label={cat && needsFinancialYear(cat) ? 'Financial year' : 'Financial year (optional)'}
            required={!!cat && needsFinancialYear(cat)}
            placeholder="2025-26"
            maxLength={7}
            value={f.financialYear}
            error={errors.financialYear}
            onChange={e => set('financialYear', e.target.value)}
          />
          {expiry && (
            <div className="grid gap-x-3 sm:grid-cols-2">
              <Input
                label={cat && needsValidity(cat, true) ? 'Valid from' : 'Valid from (optional)'}
                type="date"
                required={!!cat && needsValidity(cat, true)}
                value={f.validFrom}
                error={errors.validFrom}
                onChange={e => set('validFrom', e.target.value)}
              />
              <Input
                label={cat && needsValidity(cat, true) ? 'Valid until' : 'Valid until (optional)'}
                type="date"
                required={!!cat && needsValidity(cat, true)}
                value={f.validUntil}
                error={errors.validUntil}
                onChange={e => set('validUntil', e.target.value)}
              />
            </div>
          )}
        </>
      )}
      <Textarea
        label="Description (optional)"
        rows={2}
        maxLength={1000}
        value={f.description}
        error={errors.description}
        onChange={e => set('description', e.target.value)}
      />
    </>
  );
}

function useForm(initial: DocumentForm) {
  const [f, setF] = useState<DocumentForm>(initial);
  const set = <K extends keyof DocumentForm>(k: K, v: DocumentForm[K]) => setF(x => ({ ...x, [k]: v }));
  return { f, set };
}

/**
 * Upload drawer (spec 11.1): file (purpose `DOCUMENT`, up to 50 MB), folder, title, category, tags, financial year,
 * validity. POST /documents (Idem) creates the document with version 1. `409 FILE_NOT_READY` while the file is still
 * being checked: the member tries again.
 */
export function UploadDrawer({
  folders,
  folderId,
  onClose,
  onDone,
}: {
  folders: FolderNode[];
  folderId: number | null;
  onClose: () => void;
  onDone: (id: number) => void;
}) {
  const caps = useDocumentsCaps();
  const toast = useToast();
  const { f, set } = useForm(emptyDocumentForm(folderId));
  const [fileId, setFileId] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { uploading, track } = useUploadsPending();
  const expiry = caps.library.editValidity;

  const save = async () => {
    const bad = documentErrors(f, { expiry, fileId });
    setErrors(bad);
    setError(null);
    if (Object.keys(bad).length) return;
    setBusy(true);
    try {
      const d = await documentsService.create(documentInput(f, fileId!, expiry));
      toast.show('Document uploaded.');
      onDone(d.id);
    } catch (e) {
      setErrors(fieldErrorsOf(e));
      setError(documentsError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open
      onClose={onClose}
      title="Upload a document"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} disabled={uploading} onClick={save}>
            Upload
          </Button>
        </div>
      }
    >
      {error && (
        <div className="mb-3">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      <FileField
        label="File"
        purpose="DOCUMENT"
        accept={DOCUMENT_ACCEPT}
        maxBytes={DOCUMENT_MAX_BYTES}
        hint="PDF, image, Word, Excel or text, up to 50 MB."
        onChange={setFileId}
        onBusyChange={track}
      />
      {errors.fileId && (
        <p role="alert" className="-mt-3 mb-3 text-[12.5px] font-medium text-bad">
          {errors.fileId}
        </p>
      )}
      <DocumentFields f={f} set={set} errors={errors} folders={folders} />
      <Input
        label="Note for this version (optional)"
        maxLength={300}
        value={f.changeNote}
        error={errors.changeNote}
        onChange={e => set('changeNote', e.target.value)}
      />
    </Drawer>
  );
}

/** Edit metadata or move (PATCH /documents/:id with `version`); source-managed documents: title, tags, description. */
export function EditDocumentDialog({
  doc,
  folders,
  onClose,
  onDone,
}: {
  doc: DocumentDetail;
  folders: FolderNode[];
  onClose: () => void;
  onDone: () => void;
}) {
  const caps = useDocumentsCaps();
  const { f, set } = useForm(formOfDocument(doc));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const expiry = caps.library.editValidity;
  return (
    <FormDialog
      title="Edit document"
      submitLabel="Save"
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const bad = documentErrors(f, { expiry: expiry && !doc.sourceManaged, editing: true });
        setErrors(bad);
        if (Object.keys(bad).length) return { error: '' };
        const body = documentPatch(doc, f, expiry);
        if (Object.keys(body).length === 1) return { message: 'Nothing to change.' };
        try {
          await documentsService.update(doc.id, body);
          return { message: 'Document saved.' };
        } catch (e) {
          setErrors(fieldErrorsOf(e));
          return { error: documentsError(e) };
        }
      }}
    >
      {doc.sourceManaged && (
        <p className="mb-3 text-[13.5px] text-muted">
          This document is kept by another module: only the title, tags and description can change here.
        </p>
      )}
      <DocumentFields f={f} set={set} errors={errors} folders={folders} sourceManaged={doc.sourceManaged} />
    </FormDialog>
  );
}

/**
 * Add a version (POST …/versions, Idem; at most 50, `422 VERSION_LIMIT_REACHED`). A new validity resets the expiry
 * reminders (BR-23-12).
 */
export function AddVersionDialog({
  doc,
  onClose,
  onDone,
}: {
  doc: DocumentDetail;
  onClose: () => void;
  onDone: () => void;
}) {
  const caps = useDocumentsCaps();
  const [fileId, setFileId] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [from, setFrom] = useState(doc.validFrom ?? '');
  const [until, setUntil] = useState(doc.validUntil ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { uploading, track } = useUploadsPending();
  const expiry = caps.library.editValidity;
  return (
    <FormDialog
      title="Add a new version"
      description={doc.title}
      submitLabel={uploading ? 'Uploading…' : 'Add version'}
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const bad: Record<string, string> = {};
        if (uploading) return { error: 'Wait for the file to finish uploading.' };
        if (!fileId) bad.fileId = 'Attach the file.';
        if (note.trim().length > 300) bad.changeNote = 'Use at most 300 characters.';
        if (expiry) Object.assign(bad, validityErrors(from, until, false));
        setErrors(bad);
        if (Object.keys(bad).length) return { error: bad.fileId ?? '' };
        try {
          await documentsService.addVersion(doc.id, {
            version: doc.version,
            fileId: fileId!,
            ...(note.trim() ? { changeNote: note.trim() } : {}),
            ...(expiry && from && from !== doc.validFrom ? { validFrom: from } : {}),
            ...(expiry && until && until !== doc.validUntil ? { validUntil: until } : {}),
          });
          return { message: 'New version added.' };
        } catch (e) {
          setErrors(fieldErrorsOf(e));
          return { error: documentsError(e) };
        }
      }}
    >
      <FileField
        label="File"
        purpose="DOCUMENT"
        accept={DOCUMENT_ACCEPT}
        maxBytes={DOCUMENT_MAX_BYTES}
        onChange={setFileId}
        onBusyChange={track}
      />
      <Input
        label="What changed (optional)"
        maxLength={300}
        value={note}
        error={errors.changeNote}
        onChange={e => setNote(e.target.value)}
      />
      {expiry && (
        <div className="grid gap-x-3 sm:grid-cols-2">
          <Input
            label="Valid from"
            type="date"
            value={from}
            error={errors.validFrom}
            onChange={e => setFrom(e.target.value)}
          />
          <Input
            label="Valid until"
            type="date"
            value={until}
            error={errors.validUntil}
            onChange={e => setUntil(e.target.value)}
          />
        </div>
      )}
    </FormDialog>
  );
}
