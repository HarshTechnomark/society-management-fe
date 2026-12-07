'use client';
import { Card } from '@/components/common/PageHead';
import { KV, Section } from '@/components/residents/common';
import type { StorageView } from '@/types/documents';
import { CATEGORY_LABEL, fileSize, storageTone } from '../format';
import { useStorage } from '../hooks';
import { DocLoad } from './parts';

const FILL: Record<string, string> = {
  ok: 'bg-[#2f8a5f]',
  warn: 'bg-[#c98a1a]',
  bad: 'bg-bad',
  info: 'bg-navy',
  neutral: 'bg-navy',
  gold: 'bg-navy',
};
const PURPOSE_LABEL: Record<string, string> = {
  DOCUMENT: 'Library documents',
  EXPORT_FILE: 'Exports and packs',
  RULE_EVIDENCE: 'Rule evidence',
};
const purposeLabel = (p: string) =>
  PURPOSE_LABEL[p] ?? p.charAt(0) + p.slice(1).toLowerCase().replace(/_/g, ' ');

/** "8 GB of 10 GB used (80 %)" or "8 GB used" with no limit. */
export function storageText(s: StorageView): string {
  if (s.limitBytes == null) return `${fileSize(s.usedBytes)} used (no limit in your plan)`;
  return `${fileSize(s.usedBytes)} of ${fileSize(s.limitBytes)} used${s.percent != null ? ` (${Math.round(s.percent)} %)` : ''}`;
}

function Bar({ s }: { s: StorageView }) {
  const tone = storageTone(s.percent, s.warnPercent);
  const pct = Math.max(0, Math.min(100, s.percent ?? 0));
  return (
    <div>
      <div
        role="meter"
        aria-label="Storage used"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
        aria-valuetext={storageText(s)}
        className="h-2.5 w-full overflow-hidden rounded-full bg-black/10"
      >
        <div className={`h-full ${FILL[tone]}`} style={{ width: `${s.limitBytes == null ? 0 : pct}%` }} />
      </div>
      <p className="mt-1.5 text-[13px] text-muted">{storageText(s)}</p>
      {s.percent != null && s.percent >= s.warnPercent && (
        <p className="text-[13px] font-semibold text-bad">
          {s.percent >= 100
            ? 'Storage is full: new uploads are refused until space is freed or the plan grows.'
            : 'Storage is nearly full.'}
        </p>
      )}
    </div>
  );
}

/** The storage bar above the library (BR-23-13, `documents.documents.edit`); opens the storage tab. */
export function StorageBar({ onOpen }: { onOpen: () => void }) {
  const load = useStorage();
  if (!load.data) return null;
  return (
    <button type="button" className="mb-4 block w-full text-left" onClick={onOpen} aria-label="Open storage">
      <Bar s={load.data} />
    </button>
  );
}

/** Storage tab: usage against `limit.storage_gb`, bytes by purpose and by document category. */
export function StoragePanel() {
  const load = useStorage();
  return (
    <DocLoad load={load} feature="Storage">
      {s => (
        <Card>
          <Bar s={s} />
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Section title="By kind of file">
              <dl>
                {s.byPurpose.length === 0 && <p className="text-[13.5px] text-muted">Nothing stored.</p>}
                {s.byPurpose.map(p => (
                  <KV key={p.purpose} label={purposeLabel(p.purpose)}>
                    {fileSize(p.bytes)}
                  </KV>
                ))}
              </dl>
            </Section>
            <Section title="Library by category">
              <dl>
                {s.byCategory.length === 0 && <p className="text-[13.5px] text-muted">No documents yet.</p>}
                {s.byCategory.map(c => (
                  <KV key={c.category} label={CATEGORY_LABEL[c.category] ?? c.category}>
                    {fileSize(c.bytes)}
                  </KV>
                ))}
              </dl>
            </Section>
          </div>
        </Card>
      )}
    </DocLoad>
  );
}
