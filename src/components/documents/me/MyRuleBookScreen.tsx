'use client';
import { useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { useToast } from '@/components/ui/Toast';
import { inr } from '@/lib/money';
import { meDocumentsService } from '@/services/documents.library';
import { residentNoticesService } from '@/services/residentNotices.service';
import type { MyRule, MyRuleBook } from '@/types/documents';
import { RULE_CATEGORY_LABEL, documentsError } from '../format';
import { useDocumentsCaps, useMyRuleBook } from '../hooks';
import { RuleLoad, dateTime, dayText, openDownload } from '../rules/parts';

function RuleCard({ rule, onAcknowledged }: { rule: MyRule; onAcknowledged: (at: string) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ack = async () => {
    if (!rule.noticeId) return;
    setBusy(true);
    setError(null);
    try {
      const r = await residentNoticesService.acknowledge(rule.noticeId);
      onAcknowledged(r.acknowledgedAt || new Date().toISOString());
      toast.show('Thank you. Your acknowledgement is saved.');
    } catch (e) {
      setError(documentsError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="glass p-4" data-testid={`rule-${rule.ruleKey}`}>
      <div className="mb-1 flex flex-wrap items-start justify-between gap-2">
        <h2 className="text-[16px] font-bold">{rule.title}</h2>
        <Chip tone="neutral">{RULE_CATEGORY_LABEL[rule.category] ?? rule.category}</Chip>
      </div>
      <p className="mb-2 text-[12.5px] text-muted">
        In force from {dayText(rule.effectiveFrom)}
        {rule.isFineable && rule.defaultFinePaise > 0 ? ` · fine from ${inr(rule.defaultFinePaise)}` : ''}
      </p>
      <p className="whitespace-pre-line text-[14px]">{rule.body}</p>
      {rule.requiresAck && rule.noticeId && (
        <div className="mt-3">
          {rule.acknowledgedAt ? (
            <p className="text-[13px] font-semibold text-[#14583a]">
              Acknowledged on {dateTime(rule.acknowledgedAt)}
            </p>
          ) : (
            <Button size="sm" loading={busy} onClick={ack}>
              Acknowledge
            </Button>
          )}
          {error && (
            <p role="alert" className="mt-1.5 text-[12.5px] font-medium text-bad">
              {error}
            </p>
          )}
        </div>
      )}
    </li>
  );
}

function Bylaws({ bylaws }: { bylaws: NonNullable<MyRuleBook['bylaws']> }) {
  const [error, setError] = useState<string | null>(null);
  const open = async (id: number) => {
    setError(null);
    try {
      openDownload(await meDocumentsService.downloadUrl(id));
    } catch (e) {
      setError(documentsError(e));
    }
  };
  return (
    <Card title="Bye-laws" sub="The registered bye-laws of the society.">
      {error && <Alert tone="bad">{error}</Alert>}
      {bylaws.documents.length === 0 ? (
        <p className="text-[14px] text-muted">No bye-laws are uploaded yet.</p>
      ) : (
        <ul aria-label="Bye-laws" className="flex flex-col gap-2 text-[14px]">
          {bylaws.documents.map(d => (
            <li key={d.id} className="flex items-center justify-between gap-2">
              <span>
                <span className="block font-semibold">{d.title}</span>
                <span className="block text-[12.5px] text-muted">{dayText(d.versionDate)}</span>
              </span>
              <Button size="sm" variant="glass" onClick={() => void open(d.id)}>
                Download
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Book({ book }: { book: MyRuleBook }) {
  const caps = useDocumentsCaps();
  const [acked, setAcked] = useState<Record<number, string>>({});
  const rules = book.rules.map(r => (acked[r.id] ? { ...r, acknowledgedAt: acked[r.id] } : r));
  const waiting = rules.filter(r => r.requiresAck && r.noticeId && !r.acknowledgedAt).length;
  return (
    <div className="flex flex-col gap-4">
      {waiting > 0 && (
        <Alert tone="info">
          {waiting === 1 ? 'One rule asks' : `${waiting} rules ask`} you to confirm you have read it.
        </Alert>
      )}
      {rules.length === 0 ? (
        <Card>
          <p className="text-[14px] text-muted">The society has not published any rules yet.</p>
        </Card>
      ) : (
        <ul aria-label="Rules" className="flex flex-col gap-3">
          {rules.map(r => (
            <RuleCard key={r.id} rule={r} onAcknowledged={at => setAcked(a => ({ ...a, [r.id]: at }))} />
          ))}
        </ul>
      )}
      {caps.me.bylaws && book.bylaws && <Bylaws bylaws={book.bylaws} />}
    </div>
  );
}

/**
 * Resident app › Rules (spec 11.2, BR-23-49): the published rules with their fines, an Acknowledge button on rules
 * that ask for it (module 16 notice acknowledgement) and the bye-laws documents (`documents.bylaws_library`).
 */
export function MyRuleBookScreen() {
  const load = useMyRuleBook();
  return (
    <Page>
      <PageHead
        title="Rules"
        sub="The society's rules. Breaking a rule can lead to a notice, a warning or a fine."
      />
      <RuleLoad load={load} feature="Rules" rows={4}>
        {book => <Book book={book} />}
      </RuleLoad>
    </Page>
  );
}
