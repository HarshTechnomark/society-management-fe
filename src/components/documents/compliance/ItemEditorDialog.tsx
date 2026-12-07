'use client';
import { useRef, useState } from 'react';
import { FormDialog } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { complianceService } from '@/services/documents.compliance';
import {
  COMPLIANCE_CATEGORIES,
  COMPLIANCE_ITEM_TYPES,
  USER_RECURRENCES,
  type ComplianceCategory,
  type ComplianceItemDetail,
  type ComplianceItemType,
  type Recurrence,
} from '@/types/documents';
import {
  COMPLIANCE_CATEGORY_LABEL,
  ITEM_TYPE_LABEL,
  RECURRENCE_LABEL,
  VERIFY_LOCALLY_TEXT,
  documentsError,
} from '../format';
import { useComplianceTemplates, useDocumentsCaps } from '../hooks';
import { StaffPicker } from '../library/parts';
import {
  emptyItemForm,
  formOfItem,
  formOfTemplate,
  itemErrors,
  itemFieldErrors,
  itemInput,
  itemPatch,
  type ItemForm,
} from './itemForm';

/**
 * Compliance item editor (spec 11.1, 8.10): from a seeded template (`documents.compliance_templates`) or custom;
 * schedule (recurrence, first due date or months / days after the financial year end), lead and reminder days,
 * evidence, owner and backup, guidance. Edit sends the changed fields with `version`; a source item keeps its
 * schedule. `onDone` gets the saved item id.
 */
export function ItemEditorDialog({
  item,
  onClose,
  onDone,
}: {
  item?: ComplianceItemDetail;
  onClose: () => void;
  onDone: (id: number) => void;
}) {
  const caps = useDocumentsCaps();
  const templates = useComplianceTemplates(!item && caps.compliance.templates);
  const [f, setF] = useState<ItemForm>(item ? formOfItem(item) : emptyItemForm());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const savedId = useRef<number | null>(null);
  const set = <K extends keyof ItemForm>(k: K, v: ItemForm[K]) => setF(x => ({ ...x, [k]: v }));
  const source = item?.recurrence === 'SOURCE';
  const fy = f.recurrence === 'FY_END_RELATIVE';
  const template = templates.data?.find(t => t.templateKey === f.templateKey) ?? null;
  const verify = item ? item.verifyLocally : !!template?.verifyLocally;

  return (
    <FormDialog
      title={item ? 'Edit compliance item' : 'New compliance item'}
      submitLabel={item ? 'Save' : 'Add item'}
      wide
      onClose={onClose}
      onDone={() => onDone(savedId.current ?? item?.id ?? 0)}
      onSubmit={async () => {
        const bad = itemErrors(f, { anchorOptional: !!template && !template.needsAnchor });
        setErrors(bad);
        if (Object.keys(bad).length) return { error: '' };
        try {
          if (item) {
            const body = itemPatch(item, f);
            if (Object.keys(body).length === 1) return { message: 'Nothing to change.' };
            const saved = await complianceService.updateItem(item.id, body);
            savedId.current = saved.id;
            return { message: 'Item saved.' };
          }
          const saved = await complianceService.createItem(itemInput(f));
          savedId.current = saved.id;
          return { message: 'Item added. Its due dates are on the calendar.' };
        } catch (e) {
          setErrors(itemFieldErrors(e, fy));
          return { error: documentsError(e) };
        }
      }}
    >
      {!item && caps.compliance.templates && (
        <Select
          label="Start from a template"
          value={f.templateKey ?? ''}
          onChange={e => {
            const t = templates.data?.find(x => x.templateKey === e.target.value);
            setF(t ? formOfTemplate(t, f) : { ...f, templateKey: null });
          }}
          options={[
            { value: '', label: templates.loading ? 'Loading templates…' : 'Custom item (no template)' },
            ...(templates.data ?? []).map(t => ({ value: t.templateKey, label: t.title })),
          ]}
        />
      )}
      {verify && (
        <div className="mb-3">
          <Alert tone="info">{template?.disclaimer || VERIFY_LOCALLY_TEXT}</Alert>
        </div>
      )}
      <Input
        label="Title"
        required
        maxLength={150}
        value={f.title}
        error={errors.title}
        onChange={e => set('title', e.target.value)}
      />
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Select
          label="Category"
          required
          value={f.category}
          error={errors.category}
          onChange={e => set('category', e.target.value as ComplianceCategory)}
          options={[
            { value: '', label: 'Choose a category' },
            ...COMPLIANCE_CATEGORIES.map(c => ({ value: c, label: COMPLIANCE_CATEGORY_LABEL[c] })),
          ]}
        />
        <Select
          label="Kind of obligation"
          required
          value={f.itemType}
          error={errors.itemType}
          onChange={e => set('itemType', e.target.value as ComplianceItemType)}
          options={[
            { value: '', label: 'Choose one' },
            ...COMPLIANCE_ITEM_TYPES.map(t => ({ value: t, label: ITEM_TYPE_LABEL[t] })),
          ]}
        />
      </div>
      {source ? (
        <p className="mb-3 text-[13.5px] text-muted">
          The due date comes from the linked record and changes there.
        </p>
      ) : (
        <div className="grid gap-x-3 sm:grid-cols-2">
          <Select
            label="Repeats"
            required
            value={f.recurrence}
            error={errors.recurrence}
            onChange={e => set('recurrence', e.target.value as Recurrence)}
            options={[
              { value: '', label: 'Choose how often' },
              ...USER_RECURRENCES.map(r => ({ value: r, label: RECURRENCE_LABEL[r] })),
            ]}
          />
          {fy ? (
            <div className="grid grid-cols-2 gap-x-3">
              <Input
                label="Months after year end"
                type="number"
                min={0}
                max={24}
                value={f.relativeMonths}
                error={errors.relativeMonths}
                onChange={e => set('relativeMonths', e.target.value)}
              />
              <Input
                label="Plus days"
                type="number"
                min={-60}
                max={60}
                value={f.relativeDays}
                error={errors.relativeDays}
                onChange={e => set('relativeDays', e.target.value)}
              />
            </div>
          ) : (
            <Input
              label={f.recurrence === 'ONE_TIME' ? 'Due date' : 'First due date'}
              type="date"
              required={!template || template.needsAnchor}
              hint={
                template && !template.needsAnchor
                  ? 'Leave empty to use the date the template sets.'
                  : undefined
              }
              value={f.anchorDate}
              error={errors.anchorDate}
              onChange={e => set('anchorDate', e.target.value)}
            />
          )}
        </div>
      )}
      {fy && (
        <p className="-mt-2 mb-3 text-[12.5px] text-muted">
          Due on the last day of the month that many months after 31 March, plus the extra days.
        </p>
      )}
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Input
          label="Shows as due this many days before"
          type="number"
          min={0}
          max={180}
          value={f.leadDays}
          error={errors.leadDays}
          onChange={e => set('leadDays', e.target.value)}
        />
        <Input
          label="Reminders (days before)"
          value={f.reminderDays}
          error={errors.reminderDays}
          hint="1 to 5 numbers, for example 30, 7, 1"
          onChange={e => set('reminderDays', e.target.value)}
        />
      </div>
      <Checkbox
        label="Evidence is needed to mark it done"
        checked={f.evidenceRequired}
        onChange={e => set('evidenceRequired', e.target.checked)}
      />
      <div className="mt-3 grid gap-x-3 sm:grid-cols-2">
        <StaffPicker
          label="Owner"
          value={f.owner}
          error={errors.ownerUserId}
          onChange={p => set('owner', p)}
        />
        <StaffPicker
          label="Backup"
          value={f.backup}
          error={errors.backupUserId}
          onChange={p => set('backup', p)}
        />
      </div>
      <Textarea
        label="Guidance (optional)"
        rows={2}
        maxLength={500}
        value={f.guidance}
        error={errors.guidance}
        onChange={e => set('guidance', e.target.value)}
      />
    </FormDialog>
  );
}
