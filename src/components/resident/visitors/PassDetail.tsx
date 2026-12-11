'use client';
import { useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Modal } from '@/components/ui/Modal';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { PERMISSIONS } from '@/constants/permissions';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { ApiError } from '@/lib/apiClient';
import { useT } from '@/lib/i18n';
import { useAppConfig } from '@/lib/resident/appConfig';
import { useOnline } from '@/lib/resident/online';
import { residentVisitorsService as svc } from '@/services/residentVisitors.service';
import type { MyPassDetail } from '@/types/residentVisitors';
import { NeedsInternet, PageError, Skeleton } from '../states/States';
import { errorText } from '../states/errorKey';
import { PassCode, VisitorsNav, passTone, sharePass, useSocietyZone, validityText } from './common';

/**
 * Visitors › Passes › one pass (spec 11.7): code, QR, validity, entries used, Share, Cancel, Regenerate code. The code is
 * only ever in memory (BR-25-31 offline copy: part d).
 */
export function PassDetail({ passId }: { passId: number }) {
  const { t } = useT();
  const q = useLoad(() => svc.pass(passId), passId);
  const [pass, setPass] = useState<MyPassDetail | null>(null);
  const shown = pass && pass.id === passId ? pass : q.data;
  return (
    <Page>
      <PageHead title={t('visitors.pass.title')} />
      <VisitorsNav />
      {q.error ? (
        <PageError error={q.error} onRetry={q.reload} />
      ) : !shown ? (
        <Skeleton lines={6} card />
      ) : (
        <Body pass={shown} onChange={setPass} reload={q.reload} />
      )}
    </Page>
  );
}

function Body({
  pass,
  onChange,
  reload,
}: {
  pass: MyPassDetail;
  onChange: (p: MyPassDetail) => void;
  reload: () => void;
}) {
  const { t, locale } = useT();
  const zone = useSocietyZone();
  const toast = useToast();
  const online = useOnline();
  const { config } = useAppConfig();
  const canCreate = usePermission(PERMISSIONS.resident.visitors.create);
  const [dialog, setDialog] = useState<'cancel' | 'regenerate' | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const active = pass.status === 'ACTIVE';

  const run = async () => {
    setBusy(true);
    setProblem(null);
    try {
      if (dialog === 'cancel') {
        const p = await svc.cancelPass(pass.id, {
          version: pass.version,
          ...(reason.trim() ? { reason: reason.trim() } : {}),
        });
        onChange({ ...pass, ...p, code: pass.code, qrToken: '', shareUrl: '' });
        toast.show(t('visitors.pass.cancelled'));
      } else {
        const s = await svc.regenerateCode(pass.id, pass.version);
        onChange({ ...pass, code: s.code, qrToken: s.qrToken, shareUrl: s.shareUrl, version: s.version });
        toast.show(t('visitors.pass.regenerated'));
      }
      setDialog(null);
      setReason('');
    } catch (e) {
      setProblem(errorText(e));
      setDialog(null);
      if (e instanceof ApiError && e.code === 'STALE_VERSION') reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4 min-[1001px]:grid-cols-[320px_1fr]">
      <Card>
        {active ? (
          <PassCode code={pass.code} qrToken={pass.qrToken} name={pass.visitorName} />
        ) : (
          <p className="py-6 text-center text-[14px] text-muted">{t('visitors.pass.notUsable')}</p>
        )}
      </Card>
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="text-[20px] font-bold">{pass.visitorName}</h2>
          <Chip tone={passTone(pass.status)}>{t('visitors.passStatus', { status: pass.status })}</Chip>
        </div>
        <p className="text-[13.5px] text-muted">
          {t('visitors.type', { type: pass.visitorType })} ·{' '}
          {t(pass.passType === 'RECURRING' ? 'visitors.pass.recurring' : 'visitors.pass.oneTime')}
          {pass.visitorMobile || pass.visitorMobileMasked
            ? ` · ${pass.visitorMobile ?? pass.visitorMobileMasked}`
            : ''}
        </p>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[14px]">
          <dt className="text-muted">{t('visitors.pass.validity')}</dt>
          <dd className="font-semibold">{validityText(pass, t, locale, zone)}</dd>
          <dt className="text-muted">{t('visitors.pass.used')}</dt>
          <dd className="font-semibold">
            {pass.maxEntries !== null
              ? t('visitors.pass.entries', { used: pass.entriesUsed, max: pass.maxEntries })
              : t('visitors.pass.entriesOpen', { count: pass.entriesUsed })}
          </dd>
          <dt className="text-muted">{t('visitors.new.guests')}</dt>
          <dd className="font-semibold">{pass.guestCount}</dd>
          {pass.purpose && (
            <>
              <dt className="text-muted">{t('visitors.new.purpose')}</dt>
              <dd className="font-semibold">{pass.purpose}</dd>
            </>
          )}
        </dl>
        {problem && (
          <Alert tone="bad" className="mt-3">
            {problem}
          </Alert>
        )}
        {note && (
          <Alert tone="info" className="mt-3">
            {note}
          </Alert>
        )}
        {active && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button
              onClick={async () => {
                if ((await sharePass(pass, t, config?.society?.name ?? '')) === 'copied')
                  setNote(t('visitors.pass.copied'));
              }}
            >
              {t('visitors.pass.share')}
            </Button>
            {canCreate && (
              <>
                <Button variant="glass" disabled={!online} onClick={() => setDialog('regenerate')}>
                  {t('visitors.pass.regenerate')}
                </Button>
                <Button variant="danger-soft" disabled={!online} onClick={() => setDialog('cancel')}>
                  {t('visitors.pass.cancel')}
                </Button>
              </>
            )}
            {!online && <NeedsInternet />}
          </div>
        )}
      </Card>
      <Modal
        open={dialog !== null}
        onClose={() => !busy && setDialog(null)}
        title={t(dialog === 'cancel' ? 'visitors.pass.cancelTitle' : 'visitors.pass.regenerateTitle')}
        description={t(dialog === 'cancel' ? 'visitors.pass.cancelText' : 'visitors.pass.regenerateText')}
        footer={
          <>
            <Button variant="ghost" disabled={busy} onClick={() => setDialog(null)}>
              {t('visitors.keep')}
            </Button>
            <Button variant={dialog === 'cancel' ? 'danger' : 'primary'} loading={busy} onClick={run}>
              {t(dialog === 'cancel' ? 'visitors.pass.cancel' : 'visitors.pass.regenerate')}
            </Button>
          </>
        }
      >
        {dialog === 'cancel' && (
          <Textarea
            label={t('visitors.pass.cancelReason')}
            maxLength={200}
            value={reason}
            onChange={e => setReason(e.target.value)}
          />
        )}
      </Modal>
    </div>
  );
}
