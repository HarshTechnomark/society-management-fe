'use client';
import { useEffect, useState } from 'react';
import { FormDialog } from '@/components/residents/common';
import { Chip } from '@/components/ui/Chip';
import { cx } from '@/components/ui/cx';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { accessControlService } from '@/services/access-control.service';
import { foldersService } from '@/services/documents.library';
import { flattenFolders } from '@/services/documentsMappers';
import { ACCESS_MODES, type AccessMode, type FolderNode, type FolderPatch } from '@/types/documents';
import { ACCESS_MODE_LABEL, documentsError, fieldErrorsOf } from '../format';

/** BR-23-1: folders go at most 4 levels deep (root = level 1, `depth` 0). */
export const MAX_FOLDER_DEPTH = 4;

/** Ids of `id` and every folder below it (a folder cannot move inside itself, BR-23-1 `FOLDER_CYCLE`). */
export function subtreeIds(roots: FolderNode[], id: number): Set<number> {
  const node = flattenFolders(roots).find(f => f.id === id);
  return new Set(node ? flattenFolders([node]).map(f => f.id) : [id]);
}
/** Height of a subtree (a leaf is 1). */
const heightOf = (f: FolderNode): number => 1 + Math.max(0, ...f.children.map(heightOf));

export interface FolderForm {
  name: string;
  description: string;
  accessMode: AccessMode;
  roleKeys: string[];
  parentId: number | null;
}

/** 8.3 client checks: name 1-100 without `/` or `\`, description up to 300, 1-10 role keys for ROLES. */
export function folderErrors(f: FolderForm): Record<string, string> {
  const e: Record<string, string> = {};
  const n = f.name.trim();
  if (n.length < 1 || n.length > 100) e.name = 'Enter a name of 1 to 100 characters.';
  else if (/[/\\]/.test(n)) e.name = 'A folder name cannot contain / or \\.';
  if (f.description.trim().length > 300) e.description = 'Use at most 300 characters.';
  if (f.accessMode === 'ROLES' && (f.roleKeys.length < 1 || f.roleKeys.length > 10))
    e.roleKeys = 'Pick 1 to 10 roles.';
  return e;
}

/**
 * The folder tree (D16: roots with nested `children`): "All documents" then every folder with its ACTIVE document
 * count and a hold mark. Used in the desktop side column and the phone folder sheet.
 */
export function FolderTree({
  roots,
  selected,
  onSelect,
}: {
  roots: FolderNode[];
  selected: number | null;
  onSelect: (id: number | null) => void;
}) {
  const item = (f: FolderNode) => (
    <li key={f.id}>
      <button
        type="button"
        aria-current={selected === f.id ? 'true' : undefined}
        onClick={() => onSelect(f.id)}
        className={cx(
          'flex w-full items-center justify-between gap-2 rounded-[10px] py-1.5 pr-2 text-left text-[14px]',
          selected === f.id ? 'bg-navy text-[#FDF8EE]' : 'hover:bg-black/5',
        )}
        style={{ paddingLeft: 8 + f.depth * 14 }}
      >
        <span className="min-w-0 truncate">
          {f.name}
          {f.legalHold && <span className="sr-only"> (legal hold)</span>}
        </span>
        <span className="flex shrink-0 items-center gap-1 text-[12px] opacity-80">
          {f.legalHold && <span aria-hidden="true">Hold</span>}
          {f.documentCount}
        </span>
      </button>
      {f.children.length > 0 && <ul>{f.children.map(item)}</ul>}
    </li>
  );
  return (
    <nav aria-label="Folders">
      <ul className="space-y-0.5">
        <li>
          <button
            type="button"
            aria-current={selected == null ? 'true' : undefined}
            onClick={() => onSelect(null)}
            className={cx(
              'w-full rounded-[10px] px-2 py-1.5 text-left text-[14px] font-semibold',
              selected == null ? 'bg-navy text-[#FDF8EE]' : 'hover:bg-black/5',
            )}
          >
            All documents
          </button>
        </li>
        {roots.map(item)}
      </ul>
    </nav>
  );
}

/**
 * Create a folder (8.3 POST, Idem) under `parent`, or change one (PATCH with `version`): name, description, who can
 * see it, roles and where it sits. System folders change only who can see them (`409 FOLDER_SYSTEM_PROTECTED`).
 * A new folder starts with its parent's access (BR-23-3).
 */
export function FolderDialog({
  roots,
  folder,
  parent,
  onClose,
  onDone,
}: {
  roots: FolderNode[];
  /** The folder to change; absent to create. */
  folder?: FolderNode;
  /** The parent of a new folder (null = top level). */
  parent?: FolderNode | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const system = !!folder?.systemKey;
  const [f, setF] = useState<FolderForm>({
    name: folder?.name ?? '',
    description: folder?.description ?? '',
    accessMode: folder?.accessMode ?? parent?.accessMode ?? 'COMMITTEE_ONLY',
    roleKeys: folder?.roleKeys ?? parent?.roleKeys ?? [],
    parentId: folder ? folder.parentId : (parent?.id ?? null),
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [roles, setRoles] = useState<{ key: string; name: string }[] | null>(null);
  const set = <K extends keyof FolderForm>(k: K, v: FolderForm[K]) => setF(x => ({ ...x, [k]: v }));
  const wantsRoles = f.accessMode === 'ROLES';
  useEffect(() => {
    if (!wantsRoles || roles) return;
    accessControlService
      .roles({ scope: 'society' })
      .then(r => setRoles(r.data.map(x => ({ key: x.key, name: x.name }))))
      .catch(() => setRoles([]));
  }, [wantsRoles, roles]);

  // Where a folder may move: not inside itself, and the whole subtree must still fit in 4 levels.
  const blocked = folder ? subtreeIds(roots, folder.id) : new Set<number>();
  const height = folder ? heightOf(folder) : 1;
  const targets = flattenFolders(roots).filter(
    x => !blocked.has(x.id) && x.depth + 1 + height <= MAX_FOLDER_DEPTH,
  );
  const roleOptions = [
    ...(roles ?? []),
    ...f.roleKeys.filter(k => !roles?.some(r => r.key === k)).map(k => ({ key: k, name: k })),
  ];

  return (
    <FormDialog
      title={
        folder ? `Change folder: ${folder.name}` : parent ? `New folder in ${parent.name}` : 'New folder'
      }
      submitLabel={folder ? 'Save' : 'Create folder'}
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const bad = folderErrors(f);
        setErrors(bad);
        if (Object.keys(bad).length) return { error: '' };
        const roleKeys = wantsRoles ? f.roleKeys : undefined;
        try {
          if (folder) {
            const body: FolderPatch = { version: folder.version };
            if (!system) {
              if (f.name.trim() !== folder.name) body.name = f.name.trim();
              if (f.description.trim() !== (folder.description ?? ''))
                body.description = f.description.trim();
              if (f.parentId !== folder.parentId) body.parentId = f.parentId;
            }
            if (f.accessMode !== folder.accessMode) body.accessMode = f.accessMode;
            const rolesChanged = JSON.stringify(f.roleKeys) !== JSON.stringify(folder.roleKeys ?? []);
            if (wantsRoles && (body.accessMode || rolesChanged)) body.roleKeys = roleKeys;
            if (Object.keys(body).length === 1) return { message: 'Nothing to change.' };
            await foldersService.update(folder.id, body);
            return { message: 'Folder saved.' };
          }
          await foldersService.create({
            parentId: f.parentId,
            name: f.name.trim(),
            ...(f.description.trim() ? { description: f.description.trim() } : {}),
            accessMode: f.accessMode,
            ...(roleKeys ? { roleKeys } : {}),
          });
          return { message: 'Folder created.' };
        } catch (e) {
          setErrors(fieldErrorsOf(e));
          return { error: documentsError(e) };
        }
      }}
    >
      {system && (
        <p className="mb-3 text-[13.5px] text-muted">
          This is a standard folder: only who can see it can change.
        </p>
      )}
      <Input
        label="Name"
        required
        maxLength={100}
        value={f.name}
        disabled={system}
        error={errors.name}
        onChange={e => set('name', e.target.value)}
      />
      <Textarea
        label="Description (optional)"
        rows={2}
        maxLength={300}
        value={f.description}
        disabled={system}
        error={errors.description}
        onChange={e => set('description', e.target.value)}
      />
      <Select
        label="Who can see it"
        value={f.accessMode}
        error={errors.accessMode}
        onChange={e => set('accessMode', e.target.value as AccessMode)}
        options={ACCESS_MODES.map(m => ({ value: m, label: ACCESS_MODE_LABEL[m] }))}
        hint="Chairman and Secretary always see every folder. Subfolders do not follow later changes."
      />
      {wantsRoles && (
        <fieldset className="mb-4">
          <legend className="mb-1.5 text-[13px] font-semibold">Roles that can see it</legend>
          {roles == null ? (
            <p className="text-[13px] text-muted">Loading roles…</p>
          ) : roleOptions.length === 0 ? (
            <p className="text-[13px] text-muted">No roles found.</p>
          ) : (
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {roleOptions.map(r => (
                <label key={r.key} className="flex items-center gap-1.5 text-[14px]">
                  <input
                    type="checkbox"
                    checked={f.roleKeys.includes(r.key)}
                    onChange={e =>
                      set(
                        'roleKeys',
                        e.target.checked ? [...f.roleKeys, r.key] : f.roleKeys.filter(k => k !== r.key),
                      )
                    }
                  />
                  {r.name}
                </label>
              ))}
            </div>
          )}
          {errors.roleKeys && (
            <p role="alert" className="mt-1.5 text-[12.5px] font-medium text-bad">
              {errors.roleKeys}
            </p>
          )}
        </fieldset>
      )}
      {folder && !system && (
        <Select
          label="Inside"
          value={f.parentId == null ? '' : String(f.parentId)}
          error={errors.parentId}
          onChange={e => set('parentId', e.target.value ? Number(e.target.value) : null)}
          options={[
            { value: '', label: 'Top level' },
            ...targets.map(x => ({ value: String(x.id), label: `${'· '.repeat(x.depth)}${x.name}` })),
          ]}
        />
      )}
      {folder?.legalHold && <Chip tone="warn">Legal hold</Chip>}
    </FormDialog>
  );
}
