'use client';
import { useState } from 'react';
import { ErrorState } from '@/components/common/ErrorState';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { KV, Section } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { useToast } from '@/components/ui/Toast';
import { PERMISSIONS } from '@/constants/permissions';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { visitorsService } from '@/services/visitors.service';
import { ENTRY_LABEL, ENTRY_TONE, TYPE_LABEL, gateError, plainError, shortDateTime } from './format';

/** The "Show number" result: fetched per click, kept only while this drawer is open (every reveal is audited). */
type Reveal =
  | { state: 'idle' | 'loading' }
  | { state: 'shown'; mobile: string }
  | { state: 'none' }
  | { state: 'error'; message: string };

const CONFLICT_TEXT: Record<string, string> = {
  PASS_OVERUSED: 'Admitted offline after the pass was used up',
  PASS_CANCELLED: 'Admitted offline after the pass was cancelled',
  EXIT_DUPLICATE: 'Exit recorded twice; the earlier time is kept',
  CLOCK_SKEW: 'The gate device clock was wrong',
};

/** Row drawer of the visitor log (spec 11.1): photo, mobile, timeline, watchlist badge and conflict flag. */
export function EntryDrawer({
  id,
  canEdit,
  onClose,
  onChanged,
}: {
  id: number;
  canEdit: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const load = useLoad(async () => {
    const entry = await visitorsService.entry(id);
    const photo = entry.hasPhoto ? await visitorsService.photoUrl(id).catch(() => null) : null;
    return { entry, photo };
  }, id);
  const [exiting, setExiting] = useState(false);
  /** Masked by default; the full number only for `residents.contacts.view` (spec 11.1, module 09 rules). */
  const canReveal = usePermission(PERMISSIONS.residents.contacts.view);
  const [reveal, setReveal] = useState<Reveal>({ state: 'idle' });
  const showNumber = async () => {
    setReveal({ state: 'loading' });
    try {
      const mobile = await visitorsService.revealMobile(id);
      setReveal(mobile ? { state: 'shown', mobile } : { state: 'none' });
    } catch (err) {
      setReveal({ state: 'error', message: gateError(err) });
    }
  };
  const toast = useToast();
  const e = load.data?.entry;
  return (
    <Drawer open onClose={onClose} title={e ? e.visitor.name : 'Visit'}>
      {load.error != null ? (
        <ErrorState error={plainError(load.error)} />
      ) : !e ? (
        <div aria-busy="true" aria-label="Loading" className="skeleton h-40 w-full" />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap gap-2">
            <Chip tone={ENTRY_TONE[e.status]}>{ENTRY_LABEL[e.status]}</Chip>
            <Chip>{TYPE_LABEL[e.visitorType]}</Chip>
            {e.watchlist && <Chip tone="bad">Watchlist</Chip>}
            {e.syncConflict && <Chip tone="warn">Sync conflict</Chip>}
          </div>
          {e.watchlist && (
            <Alert tone="warn" className="mb-3">
              Watchlist match: {e.watchlist.reason}
            </Alert>
          )}
          {e.syncConflict && (
            <Alert tone="warn" className="mb-3">
              {CONFLICT_TEXT[e.syncConflict] ?? e.syncConflict}
            </Alert>
          )}
          {load.data?.photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={load.data.photo}
              alt={`Photo of ${e.visitor.name}`}
              className="mb-4 max-h-56 rounded-2xl object-cover"
            />
          ) : (
            <p className="mb-4 text-[13px] text-muted">
              {e.hasPhoto ? 'The photo is not available.' : 'No photo (photos are kept for 30 days).'}
            </p>
          )}
          <Section title="Visit">
            <dl>
              <KV label="Mobile">
                {reveal.state === 'shown' ? reveal.mobile : (e.visitor.mobileMasked ?? '-')}
                {canReveal &&
                  e.visitor.mobileMasked &&
                  (reveal.state === 'idle' || reveal.state === 'loading') && (
                    <Button
                      size="xs"
                      variant="glass"
                      className="ml-2"
                      disabled={reveal.state === 'loading'}
                      onClick={() => void showNumber()}
                    >
                      Show number
                    </Button>
                  )}
                {reveal.state === 'none' && (
                  <span className="block text-[12.5px] text-muted">
                    The number is no longer stored for this visitor.
                  </span>
                )}
                {reveal.state === 'error' && (
                  <span role="alert" className="block text-[12.5px] text-muted">
                    Could not show the number: {reveal.message}
                  </span>
                )}
              </KV>
              <KV label="To">
                {e.destination === 'SOCIETY_OFFICE' ? 'Society office' : (e.unitLabel ?? '-')}
              </KV>
              <KV label="Purpose">{e.purpose ?? '-'}</KV>
              <KV label="Guests">{e.guestCount}</KV>
              <KV label="Vehicle">{e.vehicleNumber ?? '-'}</KV>
              <KV label="Approved via">
                {e.approvedVia ?? '-'}
                {e.decidedByName ? ` · ${e.decidedByName}` : ''}
              </KV>
              <KV label="Gate">{e.entryGate?.name ?? '-'}</KV>
              <KV label="In">{shortDateTime(e.checkedInAt)}</KV>
              <KV label="Out">
                {e.checkedOutAt
                  ? `${shortDateTime(e.checkedOutAt)}${e.exitGate ? ` · ${e.exitGate.name}` : ''}`
                  : '-'}
              </KV>
              <KV label="Visits so far">{e.visitor.visitCount}</KV>
            </dl>
          </Section>
          <Section title="Timeline">
            {e.timeline.length === 0 ? (
              <p className="text-[13px] text-muted">No events yet.</p>
            ) : (
              <ol aria-label="Visit timeline" className="flex flex-col gap-2">
                {e.timeline.map((t, i) => (
                  <li key={i} className="text-[14px]">
                    <span className="font-semibold">{t.label}</span>
                    <span className="block text-[12.5px] text-muted">
                      {[shortDateTime(t.at), t.byName, t.note].filter(Boolean).join(' · ')}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Section>
          {canEdit && e.status === 'INSIDE' && (
            <Button variant="glass" onClick={() => setExiting(true)}>
              Mark exited
            </Button>
          )}
        </>
      )}
      {e && (
        <ConfirmReason
          open={exiting}
          title="Mark exited"
          description={`${e.visitor.name} will be shown as exited now.`}
          confirmLabel="Mark exited"
          variant="primary"
          minLength={3}
          onCancel={() => setExiting(false)}
          onConfirm={async reason => {
            try {
              await visitorsService.exit(e.id, { reason, version: e.version });
              toast.show('Marked as exited');
              setExiting(false);
              onChanged();
              load.reload();
            } catch (err) {
              toast.show(gateError(err), 'error');
            }
          }}
        />
      )}
    </Drawer>
  );
}
