'use client';
import { useState } from 'react';
import { RoleChecks, useRoles } from '@/components/approvals/rules/pickers';
import { Segments } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { ApiError } from '@/lib/apiClient';
import { savedReportsService } from '@/services/reports.saved';
import type {
  ReportSetup,
  SavedReport,
  SavedReportInput,
  SavedReportPatch,
  SavedVisibility,
} from '@/types/reports';
import { fieldErrorsOf, isStale, reportsError } from '../format';
import { useReportsCaps } from '../hooks';
import { exportParams } from '../exports/exportParts';

const MAX_ROLES = 10;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Client checks of BR-24-22 / BR-24-23 before the call (the API decides). */
export function savedFormErrors(name: string, visibility: SavedVisibility, roles: string[]) {
  const e: Record<string, string> = {};
  const n = name.trim();
  if (n.length < 2 || n.length > 80) e.name = 'Use 2 to 80 characters.';
  else if (/[\u0000-\u001f\u007f]/.test(n)) e.name = 'Remove special characters.';
  if (visibility === 'SHARED' && (roles.length < 1 || roles.length > MAX_ROLES))
    e.sharedRoleKeys = `Pick 1 to ${MAX_ROLES} roles.`;
  return e;
}

/**
 * Spec 11.3 "Save report" (Premium `reports.saved_filters_and_views`): name (2-80), visibility Private or Shared with
 * 1-10 roles (Shared needs `reports.reports.export`). Saves the viewer's `setup` (`POST /reports/saved`), or updates
 * `saved` (`PATCH` with `version`; filters, columns and sort are sent only when they changed). Columns are kept only
 * with the column picker (`reports.custom_report_builder`). Rename and Share from the Saved tab use it too.
 */
export function SaveReportDialog({
  open,
  onClose,
  setup,
  saved,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  setup: ReportSetup;
  saved?: SavedReport | null;
  onSaved?: (s: SavedReport) => void;
}) {
  if (!open) return null;
  return (
    <SaveForm
      key={saved ? `${saved.id}-${saved.version}` : 'new'}
      onClose={onClose}
      setup={setup}
      saved={saved ?? null}
      onSaved={onSaved}
    />
  );
}

function SaveForm({
  onClose,
  setup,
  saved,
  onSaved,
}: {
  onClose: () => void;
  setup: ReportSetup;
  saved: SavedReport | null;
  onSaved?: (s: SavedReport) => void;
}) {
  const caps = useReportsCaps();
  const toast = useToast();
  const { roles } = useRoles();
  const [name, setName] = useState(saved?.name ?? '');
  const [visibility, setVisibility] = useState<SavedVisibility>(saved?.visibility ?? 'PRIVATE');
  const [roleKeys, setRoleKeys] = useState<string[]>(saved?.sharedRoleKeys ?? []);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const canShare = caps.saved.share;
  const editingShared = saved?.visibility === 'SHARED';

  const columns = caps.saved.columns && setup.columns?.length ? setup.columns : undefined;
  const params = exportParams(setup);

  const submit = async () => {
    const local = savedFormErrors(name, visibility, roleKeys);
    setErrors(local);
    setError(null);
    if (Object.keys(local).length) return;
    setBusy(true);
    try {
      const shared = visibility === 'SHARED' ? { sharedRoleKeys: roleKeys } : {};
      let result: SavedReport;
      if (saved) {
        const body: SavedReportPatch = { version: saved.version, name: name.trim() };
        if (visibility !== saved.visibility || !same(roleKeys, saved.sharedRoleKeys)) {
          body.visibility = visibility;
          Object.assign(body, shared);
        }
        if (!same(params, saved.params)) body.params = params;
        if (columns && !same(columns, saved.columns)) body.columns = columns;
        if (setup.sortBy && (setup.sortBy !== saved.sortBy || setup.sortDir !== saved.sortDir)) {
          body.sortBy = setup.sortBy;
          if (setup.sortDir) body.sortDir = setup.sortDir;
        }
        result = await savedReportsService.update(saved.id, body);
      } else {
        const body: SavedReportInput = {
          name: name.trim(),
          reportKey: setup.reportKey,
          params,
          ...(columns ? { columns } : {}),
          ...(setup.sortBy
            ? { sortBy: setup.sortBy, ...(setup.sortDir ? { sortDir: setup.sortDir } : {}) }
            : {}),
          visibility,
          ...shared,
        };
        result = await savedReportsService.create(body);
      }
      toast.show(saved ? 'Saved report updated' : 'Report saved');
      onSaved?.(result);
      onClose();
    } catch (e) {
      const code = e instanceof ApiError ? e.code : '';
      if (code === 'SAVED_REPORT_NAME_TAKEN') setErrors({ name: reportsError(e) });
      else if (code === 'SHARE_ROLE_INVALID') setErrors({ sharedRoleKeys: reportsError(e) });
      else {
        setErrors(fieldErrorsOf(e));
        setError(reportsError(e));
        setStale(isStale(e));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={saved ? 'Edit saved report' : 'Save report'}
      description="Run it again later with the same filters in one tap."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} onClick={submit}>
            {saved ? 'Save changes' : 'Save'}
          </Button>
        </>
      }
    >
      {error && (
        <Alert tone="bad">
          {error}
          {stale && ' Close this window and open the saved report again.'}
        </Alert>
      )}
      <Input
        label="Name"
        required
        maxLength={80}
        value={name}
        error={errors.name}
        onChange={e => setName(e.target.value)}
        placeholder="For example Big defaulters"
      />
      {(canShare || editingShared) && (
        <>
          <p className="mb-1.5 text-[13px] font-semibold">Who can see it</p>
          <Segments
            label="Visibility"
            options={[
              { key: 'PRIVATE', label: 'Only me' },
              { key: 'SHARED', label: 'Shared with roles' },
            ]}
            value={visibility}
            onChange={v => canShare && setVisibility(v as SavedVisibility)}
          />
          {!canShare && (
            <p className="mb-3 text-[12.5px] text-muted">
              Only members who can export reports can change sharing.
            </p>
          )}
        </>
      )}
      {visibility === 'SHARED' && (
        <div className="mb-3">
          <RoleChecks
            legend={`Share with (1 to ${MAX_ROLES} roles)`}
            roles={roles}
            value={roleKeys}
            onChange={setRoleKeys}
            disabled={!canShare}
            error={errors.sharedRoleKeys}
          />
          <p className="mt-1 text-[12.5px] text-muted">
            Members of these roles see it only if they may run this report.
          </p>
        </div>
      )}
      {setup.columns?.length && !caps.saved.columns ? (
        <p className="text-[12.5px] text-muted">The column choice is not saved: it needs the Premium plan.</p>
      ) : null}
    </Modal>
  );
}
