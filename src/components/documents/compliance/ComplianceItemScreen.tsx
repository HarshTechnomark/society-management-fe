'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { KV } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { complianceService } from '@/services/documents.compliance';
import type { ComplianceItemDetail } from '@/types/documents';
import {
  COMPLIANCE_CATEGORY_LABEL,
  ITEM_STATUS_CHIP,
  ITEM_TYPE_LABEL,
  OCCURRENCE_STATUS_CHIP,
  RECURRENCE_LABEL,
  VERIFY_LOCALLY_TEXT,
  guidanceText,
} from '../format';
import { useComplianceItem, useDocumentsCaps } from '../hooks';
import { DocLoad, dateTime, dayText, useDocActions } from '../library/parts';
import { ItemEditorDialog } from './ItemEditorDialog';
import { OccurrenceDrawer, dueText, libraryDocHref } from './OccurrenceDrawer';

/** Where a source-linked item came from (BR-23-69): module 21 assets have a page. */
export function sourceHref(s: ComplianceItemDetail['source']): string | null {
  if (!s) return null;
  if (s.module === 'vendors' && s.type === 'asset') return `/admin/assets/${s.id}`;
  return null;
}
function scheduleText(i: ComplianceItemDetail): string {
  if (i.recurrence === 'FY_END_RELATIVE')
    return `${i.relativeMonths ?? 0} months after the financial year end${i.relativeDays ? `, ${i.relativeDays > 0 ? 'plus' : 'minus'} ${Math.abs(i.relativeDays)} days` : ''}`;
  if (i.recurrence === 'SOURCE') return 'From the linked record';
  return `${RECURRENCE_LABEL[i.recurrence]}, from ${dayText(i.anchorDate)}`;
}

function ItemBody({ item, reload }: { item: ComplianceItemDetail; reload: () => void }) {
  const caps = useDocumentsCaps();
  const act = useDocActions(reload);
  const [dialog, setDialog] = useState<'edit' | 'pause' | 'close' | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [sl, st] = ITEM_STATUS_CHIP[item.status];
  const edit = caps.compliance.edit;
  const src = sourceHref(item.source);
  const occurrences = [...item.occurrences].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return (
    <>
      <PageHead
        title={item.title}
        sub={`${ITEM_TYPE_LABEL[item.itemType]} · ${COMPLIANCE_CATEGORY_LABEL[item.category]}`}
        actions={
          <>
            {edit && item.status !== 'CLOSED' && (
              <Button size="sm" variant="glass" onClick={() => setDialog('edit')}>
                Edit
              </Button>
            )}
            {edit && item.status === 'ACTIVE' && (
              <Button size="sm" variant="glass" onClick={() => setDialog('pause')}>
                Pause
              </Button>
            )}
            {edit && item.status === 'PAUSED' && (
              <Button
                size="sm"
                variant="glass"
                loading={act.busy === 'resume'}
                onClick={() =>
                  act.run(
                    'resume',
                    () => complianceService.resume(item.id, { version: item.version }),
                    'Item resumed.',
                  )
                }
              >
                Resume
              </Button>
            )}
            {edit && item.canClose && (
              <Button size="sm" variant="danger-soft" onClick={() => setDialog('close')}>
                Close item
              </Button>
            )}
          </>
        }
      />
      {act.banner}
      <div className="mb-3 flex flex-wrap gap-2">
        <Chip tone={st}>{sl}</Chip>
        {item.closedAt && <Chip tone="neutral">Closed {dateTime(item.closedAt)}</Chip>}
      </div>
      {item.verifyLocally && (
        <div className="mb-4">
          <Alert tone="info">{VERIFY_LOCALLY_TEXT}</Alert>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <Card title="Schedule">
          <dl>
            <KV label="Repeats">{scheduleText(item)}</KV>
            <KV label="Shows as due">{item.leadDays} days before</KV>
            <KV label="Reminders">
              {item.reminderDays.length ? `${item.reminderDays.join(', ')} days before` : '-'}
            </KV>
            <KV label="Evidence">{item.evidenceRequired ? 'Needed' : 'Optional'}</KV>
            <KV label="Owner">{item.owner?.name ?? 'Nobody yet'}</KV>
            <KV label="Backup">{item.backup?.name ?? '-'}</KV>
            {item.source && (
              <KV label="Linked record">
                {src ? (
                  <Link href={src} className="text-navy">
                    {item.source.reference ?? 'Open'}
                  </Link>
                ) : (
                  (item.source.reference ?? `${item.source.module} ${item.source.id}`)
                )}
              </KV>
            )}
            <KV label="Added">{dateTime(item.createdAt)}</KV>
          </dl>
          {guidanceText(item) && <p className="mt-3 text-[13.5px]">{guidanceText(item)}</p>}
        </Card>
        <Card title="Due dates">
          {occurrences.length === 0 ? (
            <p className="text-[14px] text-muted">No due dates in the last year or the next twelve months.</p>
          ) : (
            <Table cards caption="Due dates" head={['Period', 'Due', 'Status', 'Done']}>
              {occurrences.map(o => {
                const [label, tone] = OCCURRENCE_STATUS_CHIP[o.status];
                return (
                  <tr key={o.id} className={tr}>
                    <td data-label="Period" className={td}>
                      <button
                        type="button"
                        className="text-left font-semibold text-navy"
                        onClick={() => setOpenId(o.id)}
                      >
                        {o.periodLabel}
                      </button>
                    </td>
                    <td data-label="Due" className={td}>
                      {dayText(o.dueDate)}
                      {dueText(o) && <span className="block text-[12.5px] text-muted">{dueText(o)}</span>}
                    </td>
                    <td data-label="Status" className={td}>
                      <Chip tone={tone}>{label}</Chip>
                    </td>
                    <td data-label="Done" className={td}>
                      {o.completedOn ? dayText(o.completedOn) : '-'}
                      {o.evidenceDocumentId && (
                        <Link
                          href={libraryDocHref(o.evidenceDocumentId)}
                          className="block text-[12.5px] text-navy"
                        >
                          Evidence
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })}
            </Table>
          )}
        </Card>
      </div>
      <OccurrenceDrawer id={openId} onClose={() => setOpenId(null)} onChanged={reload} showItemLink={false} />
      {dialog === 'edit' && (
        <ItemEditorDialog
          item={item}
          onClose={() => setDialog(null)}
          onDone={() => (setDialog(null), reload())}
        />
      )}
      <ConfirmReason
        open={dialog === 'pause'}
        title="Pause this item"
        description="No reminders go out while it is paused. You can resume it later."
        confirmLabel="Pause"
        variant="primary"
        minLength={5}
        maxLength={300}
        onCancel={() => setDialog(null)}
        onConfirm={async reason => {
          setDialog(null);
          await act.run(
            'pause',
            () => complianceService.pause(item.id, { version: item.version, reason }),
            'Item paused.',
          );
        }}
      />
      <ConfirmReason
        open={dialog === 'close'}
        title="Close this item"
        description="Its open due dates stop. This cannot be undone."
        confirmLabel="Close item"
        minLength={5}
        maxLength={300}
        onCancel={() => setDialog(null)}
        onConfirm={async reason => {
          setDialog(null);
          await act.run(
            'close',
            () => complianceService.close(item.id, { version: item.version, reason }),
            'Item closed.',
          );
        }}
      />
    </>
  );
}

/**
 * Compliance › item (spec 11.1): schedule, owner and backup, guidance, linked record, every due date (open one for
 * done / not applicable), edit, pause / resume and close (custom items only).
 */
export function ComplianceItemScreen({ itemId }: { itemId: number }) {
  const load = useComplianceItem(itemId);
  return (
    <Page>
      <p className="mb-2 text-[13px]">
        <Link href="/admin/compliance" className="text-navy">
          ‹ Compliance calendar
        </Link>
      </p>
      <DocLoad load={load} feature="Compliance calendar" rows={4}>
        {item => <ItemBody item={item} reload={load.reload} />}
      </DocLoad>
    </Page>
  );
}
