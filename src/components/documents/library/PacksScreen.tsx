'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { KV, Segments } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { useToast } from '@/components/ui/Toast';
import { financialYearOfIST } from '@/lib/indiaDate';
import { packsService } from '@/services/documents.library';
import type { PackInput, PackKind, PackView } from '@/types/documents';
import { JOB_STATUS_CHIP, documentsError, fyLabel, routeId } from '../format';
import { useDocumentsCaps, usePack } from '../hooks';
import { DocLoad, dateTime } from './parts';

const BASE = '/admin/documents/packs';
/** The financial years offered: the current one and the seven before it. */
export const packYears = (current = financialYearOfIST()) =>
  Array.from({ length: 8 }, (_, i) => fyLabel(current - i));

/** BR-23-16 client check: AUDIT needs 1-5 financial years; HANDOVER takes up to 5 (none = every year). */
export function packErrors(kind: PackKind, years: string[]): string | null {
  if (kind === 'AUDIT' && years.length === 0) return 'Choose at least one financial year.';
  if (years.length > 5) return 'Choose at most 5 financial years.';
  return null;
}
export const packInput = (kind: PackKind, years: string[]): PackInput => ({
  kind,
  ...(years.length ? { financialYears: [...years].sort() } : {}),
});

const KIND_TEXT: Record<PackKind, { label: string; text: string }> = {
  HANDOVER: {
    label: 'Handover pack',
    text: 'Every active document you can see, by folder, for a new committee. Includes an index with checksums.',
  },
  AUDIT: {
    label: 'Audit pack',
    text: 'Financial statements, audit reports, insurance, licences, registers and compliance evidence of the years you choose.',
  },
};

function PackStatus({ pack, onRefresh }: { pack: PackView; onRefresh: () => void }) {
  const [sl, st] = JOB_STATUS_CHIP[pack.status];
  const running = pack.status === 'QUEUED' || pack.status === 'RUNNING';
  return (
    <Card title={KIND_TEXT[pack.kind].label}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Chip tone={st}>{sl}</Chip>
        {running && <span className="text-[13px] text-muted">This page updates by itself.</span>}
      </div>
      <dl className="mb-3">
        {pack.financialYears && pack.financialYears.length > 0 && (
          <KV label="Financial years">{pack.financialYears.join(', ')}</KV>
        )}
        {pack.documentCount != null && <KV label="Documents">{pack.documentCount}</KV>}
        <KV label="Started">{dateTime(pack.createdAt)}</KV>
        {pack.completedAt && <KV label="Finished">{dateTime(pack.completedAt)}</KV>}
      </dl>
      {pack.status === 'FAILED' && (
        <Alert tone="bad">
          The pack could not be prepared{pack.errorCode ? ` (${pack.errorCode})` : ''}. Start a new one.
        </Alert>
      )}
      {pack.status === 'READY' && (
        <div className="flex flex-wrap items-center gap-2">
          {pack.url ? (
            <Button onClick={() => window.open(pack.url!, '_blank', 'noopener')}>Download ZIP</Button>
          ) : (
            <span className="text-[13.5px] text-muted">The file is no longer available.</span>
          )}
          <Button variant="ghost" size="sm" onClick={onRefresh}>
            Get a fresh link
          </Button>
          <span className="text-[12.5px] text-muted">
            The link works for 5 minutes; the pack is kept for 7 days.
          </span>
        </div>
      )}
    </Card>
  );
}

/**
 * Documents › Packs (spec 11.1, BR-23-16): start a HANDOVER (`documents.handover_pack`) or AUDIT
 * (`documents.audit_compliance_pack`, 1-5 financial years) pack, follow its status (`usePack` polls while QUEUED or
 * RUNNING) and download the ZIP. `?open=<packId>` (deep link of `documents.pack_ready`).
 */
export function PacksScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const caps = useDocumentsCaps();
  const toast = useToast();
  const kinds = [
    ...(caps.packs.handover ? [{ key: 'HANDOVER' as const, label: 'Handover' }] : []),
    ...(caps.packs.audit ? [{ key: 'AUDIT' as const, label: 'Audit' }] : []),
  ];
  const [kind, setKind] = useState<PackKind>(kinds[0]?.key ?? 'HANDOVER');
  const [years, setYears] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [packId, setPackId] = useState<number | null>(() => routeId(params.get('open') ?? ''));
  const pack = usePack(packId);
  const options = packYears();
  const canStart = kinds.some(k => k.key === kind);

  const start = async () => {
    const bad = packErrors(kind, years);
    setError(bad);
    if (bad) return;
    setBusy(true);
    try {
      const p = await packsService.start(packInput(kind, years));
      toast.show('The pack is being prepared. We will notify you when it is ready.');
      setPackId(p.id);
      router.replace(`${BASE}?open=${p.id}`);
    } catch (e) {
      setError(documentsError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page>
      <PageHead
        title="Handover and audit packs"
        sub="A ZIP of the library for a new committee or the auditor, with an index of every file."
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Start a pack">
          {kinds.length === 0 ? (
            <p className="text-[14px] text-muted">
              Your plan keeps earlier packs readable, but new packs need the Premium plan.
            </p>
          ) : (
            <>
              {kinds.length > 1 && (
                <Segments label="Kind of pack" options={kinds} value={kind} onChange={setKind} />
              )}
              <p className="mb-3 text-[14px]">{KIND_TEXT[kind].text}</p>
              <fieldset className="mb-3">
                <legend className="mb-1.5 text-[13px] font-semibold">
                  {kind === 'AUDIT' ? 'Financial years (1 to 5)' : 'Financial years (optional, up to 5)'}
                </legend>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {options.map(y => (
                    <label key={y} className="flex items-center gap-1.5 text-[14px]">
                      <input
                        type="checkbox"
                        checked={years.includes(y)}
                        onChange={e =>
                          setYears(e.target.checked ? [...years, y] : years.filter(x => x !== y))
                        }
                      />
                      {y}
                    </label>
                  ))}
                </div>
              </fieldset>
              {error && (
                <div className="mb-3">
                  <Alert tone="bad">{error}</Alert>
                </div>
              )}
              <Button loading={busy} disabled={!canStart} onClick={start}>
                Prepare {KIND_TEXT[kind].label.toLowerCase()}
              </Button>
            </>
          )}
        </Card>
        <div>
          {packId ? (
            <DocLoad load={pack} feature="Packs" rows={2}>
              {p => <PackStatus pack={p} onRefresh={pack.reload} />}
            </DocLoad>
          ) : (
            <Card title="Your pack">
              <p className="text-[14px] text-muted">
                Start a pack: its status shows here. Only one pack is prepared at a time for the society.
              </p>
            </Card>
          )}
        </div>
      </div>
    </Page>
  );
}
