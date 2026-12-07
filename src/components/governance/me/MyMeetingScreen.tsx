'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { QrScanner, canScan } from '@/components/amenities/gate/QrScanner';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { meMeetingsService } from '@/services/governance.me';
import type { MyMeetingDetail, RsvpInput } from '@/types/governance';
import {
  AGENDA_OUTCOME_CHIP,
  ATTENDANCE_CHIP,
  MEETING_MODE_LABEL,
  MEETING_STATUS_CHIP,
  MEETING_TYPE_LABEL,
  RESOLUTION_KIND_LABEL,
  RESOLUTION_STATUS_CHIP,
  RSVP_CHIP,
  governanceError,
} from '../format';
import { useGovernanceCaps, useMyMeeting } from '../hooks';
import { LoadError, Loading, ProxyCard, tokenFromQr, whenText } from './meShared';
import { MinutesText } from '../MinutesText';

const RSVP_CHOICES: [RsvpInput['rsvp'], string][] = [
  ['YES', 'Attending'],
  ['NO', 'Not attending'],
  ['MAYBE', 'Maybe'],
];

/**
 * Resident app › Meeting (spec 11.2, 8.3): notice, agenda, RSVP, QR check-in (camera scan or the `?t=` / `?token=`
 * link the venue QR opens; the token is dropped from the URL right after use), online join, proxy form, and the
 * resolutions and minutes once published.
 */
export function MyMeetingScreen({ meetingId }: { meetingId: number }) {
  const caps = useGovernanceCaps();
  const load = useMyMeeting(meetingId);
  const m = load.data;
  const router = useRouter();
  const params = useSearchParams();
  const urlToken = params?.get('t') ?? params?.get('token') ?? null;
  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const usedToken = useRef(false);

  async function run(key: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(key);
    setNotice(null);
    try {
      await fn();
      setNotice({ tone: 'ok', text: ok });
      load.reload();
    } catch (e) {
      setNotice({ tone: 'bad', text: governanceError(e) });
    } finally {
      setBusy(null);
    }
  }
  const checkIn = (token: string) =>
    run('checkin', () => meMeetingsService.checkIn(meetingId, token), 'You are checked in.');

  // The venue QR opens this page with the token: check in once, then drop the token from the URL (BR-22-14).
  useEffect(() => {
    if (!urlToken || !m || usedToken.current) return;
    usedToken.current = true;
    router.replace(`/resident/meetings/${meetingId}`);
    void checkIn(urlToken);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlToken, m]);

  async function join() {
    setBusy('join');
    setNotice(null);
    try {
      const r = await meMeetingsService.join(meetingId);
      setLink(r.onlineLink);
      if (r.onlineLink) window.open(r.onlineLink, '_blank', 'noopener');
      load.reload();
    } catch (e) {
      setNotice({ tone: 'bad', text: governanceError(e) });
    } finally {
      setBusy(null);
    }
  }

  if (load.loading && !m)
    return (
      <Page>
        <Loading />
      </Page>
    );
  if (load.error || !m)
    return (
      <Page>
        <PageHead title="Meeting" />
        <LoadError error={load.error} retry={load.reload} />
      </Page>
    );

  const live = m.status === 'IN_PROGRESS';
  const inPerson = m.mode !== 'ONLINE';
  const online = m.mode !== 'IN_PERSON';
  const shownLink = link ?? (online ? m.onlineLink : null);
  const showProxy = caps.me.proxy && m.proxyAllowed && (m.status === 'PUBLISHED' || m.myProxy != null);

  return (
    <Page>
      <PageHead
        title={m.title}
        sub={`${MEETING_TYPE_LABEL[m.meetingType]}${m.meetingNo ? ` · ${m.meetingNo}` : ''}`}
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Chip tone={MEETING_STATUS_CHIP[m.status][1]}>{MEETING_STATUS_CHIP[m.status][0]}</Chip>
        <Chip tone={RSVP_CHIP[m.myRsvp][1]}>{RSVP_CHIP[m.myRsvp][0]}</Chip>
        {m.myAttendance !== 'NOT_MARKED' && (
          <Chip tone={ATTENDANCE_CHIP[m.myAttendance][1]}>{ATTENDANCE_CHIP[m.myAttendance][0]}</Chip>
        )}
      </div>
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="When and where">
          <dl className="grid gap-1.5 text-[14px]">
            <div>
              <dt className="inline text-muted">Starts </dt>
              <dd className="inline">{whenText(m.scheduledStartAt)}</dd>
            </div>
            <div>
              <dt className="inline text-muted">Mode </dt>
              <dd className="inline">{MEETING_MODE_LABEL[m.mode]}</dd>
            </div>
            {m.venue && (
              <div>
                <dt className="inline text-muted">Venue </dt>
                <dd className="inline">{m.venue}</dd>
              </div>
            )}
          </dl>
          {m.description && <p className="mt-3 text-[14px] whitespace-pre-line">{m.description}</p>}
          {m.noticeDownloadUrl ? (
            <p className="mt-3 text-[14px]">
              <a
                href={m.noticeDownloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-navy hover:underline"
              >
                Download the notice (PDF)
              </a>
            </p>
          ) : (
            m.noticeDocumentId != null && (
              <p className="mt-3 text-[14px]">
                The notice PDF is in{' '}
                <Link href="/resident/documents" className="font-semibold text-navy hover:underline">
                  Documents
                </Link>
                .
              </p>
            )
          )}
        </Card>

        {m.status === 'PUBLISHED' && caps.me.act && (
          <Card title="Will you attend?">
            <div className="flex flex-wrap gap-2" role="group" aria-label="RSVP">
              {RSVP_CHOICES.map(([v, label]) => (
                <Button
                  key={v}
                  size="sm"
                  variant={m.myRsvp === v ? 'primary' : 'glass'}
                  aria-pressed={m.myRsvp === v}
                  loading={busy === `rsvp-${v}`}
                  disabled={busy != null}
                  onClick={() =>
                    run(
                      `rsvp-${v}`,
                      () => meMeetingsService.rsvp(meetingId, { rsvp: v }),
                      'Your reply is saved.',
                    )
                  }
                >
                  {label}
                </Button>
              ))}
            </div>
          </Card>
        )}

        {live && (inPerson || online) && (
          <Card title="Attend">
            {m.myAttendance === 'PRESENT' ? (
              <p className="text-[14px]">You are marked present.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {inPerson && caps.me.qr && (
                  <>
                    {canScan() ? (
                      <Button loading={busy === 'checkin'} onClick={() => setScanning(true)} block>
                        Scan the venue QR
                      </Button>
                    ) : (
                      <p className="text-[14px] text-muted">
                        At the venue, scan the QR code on the screen with your phone camera to check in.
                      </p>
                    )}
                    {scanning && (
                      <QrScanner
                        onClose={() => setScanning(false)}
                        onResult={text => {
                          setScanning(false);
                          const t = tokenFromQr(text);
                          if (t) void checkIn(t);
                        }}
                      />
                    )}
                  </>
                )}
                {online && (
                  <Button variant="gold" loading={busy === 'join'} onClick={join} block>
                    Join online
                  </Button>
                )}
              </div>
            )}
            {shownLink && (
              <p className="mt-2 text-[13.5px] break-all">
                Meeting link:{' '}
                <a href={shownLink} target="_blank" rel="noreferrer" className="text-navy underline">
                  {shownLink}
                </a>
              </p>
            )}
          </Card>
        )}

        {showProxy && (
          <Card title="Proxy" sub="Name another member to attend and vote for you.">
            <ProxyCard
              purpose="MEETING_PROXY"
              refId={meetingId}
              proxy={m.myProxy}
              deadlineAt={m.proxyDeadlineAt}
              canAct={m.status === 'PUBLISHED'}
              appoint={b => meMeetingsService.appointProxy(meetingId, b)}
              withdraw={() => meMeetingsService.withdrawProxy(meetingId)}
              onDone={load.reload}
            />
          </Card>
        )}
      </div>

      <Agenda m={m} />
      {m.resolutions.length > 0 && (
        <Card title="Resolutions" className="mt-4">
          <ul className="divide-y divide-black/5">
            {m.resolutions.map(r => (
              <li key={r.id} className="py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13px] font-semibold">{r.resolutionNo}</span>
                  <Chip tone={RESOLUTION_STATUS_CHIP[r.status][1]}>
                    {RESOLUTION_STATUS_CHIP[r.status][0]}
                  </Chip>
                  <span className="text-[12.5px] text-muted">{RESOLUTION_KIND_LABEL[r.resolutionKind]}</span>
                </div>
                <p className="mt-1 text-[14px]">{r.text}</p>
                {r.hasCounts && (
                  <p className="text-[12.5px] text-muted">
                    For {r.votesFor} · Against {r.votesAgainst} · Abstain {r.votesAbstain}
                    {r.castingVote &&
                      ` · Chair's casting vote ${r.castingVote === 'FOR' ? 'for' : 'against'}`}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {(m.minutesText || m.minutesDocumentId != null || m.minutesDownloadUrl) && (
        <Card title="Minutes" className="mt-4">
          {m.minutesText && <MinutesText text={m.minutesText} />}
          {m.minutesDownloadUrl ? (
            <p className="mt-2 text-[14px]">
              <a
                href={m.minutesDownloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-navy hover:underline"
              >
                Download the signed minutes (PDF)
              </a>
            </p>
          ) : (
            m.minutesDocumentId != null && (
              <p className="mt-2 text-[14px]">
                The signed minutes PDF is in{' '}
                <Link href="/resident/documents" className="font-semibold text-navy hover:underline">
                  Documents
                </Link>
                .
              </p>
            )
          )}
        </Card>
      )}
    </Page>
  );
}

function Agenda({ m }: { m: MyMeetingDetail }) {
  const items = m.agenda.filter(a => a.kind === 'AGENDA');
  return (
    <Card title="Agenda" className="mt-4">
      {items.length === 0 ? (
        <p className="text-[14px] text-muted">The agenda is not published yet.</p>
      ) : (
        <ol className="flex flex-col gap-3" aria-label="Agenda">
          {items.map(a => (
            <li key={a.id} className="text-[14px]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">
                  {a.seq}. {a.title}
                </span>
                {a.addedAfterPublish && <Chip tone="warn">Added later</Chip>}
                {m.status !== 'PUBLISHED' && (
                  <Chip tone={AGENDA_OUTCOME_CHIP[a.outcome][1]}>{AGENDA_OUTCOME_CHIP[a.outcome][0]}</Chip>
                )}
              </div>
              {a.description && <p className="mt-0.5 text-muted">{a.description}</p>}
              {a.requiresResolution && a.draftResolutionText && (
                <p className="mt-1 rounded-[10px] bg-black/[0.04] px-2.5 py-1.5 text-[13.5px]">
                  Proposed {a.resolutionKind ? RESOLUTION_KIND_LABEL[a.resolutionKind].toLowerCase() : ''}{' '}
                  resolution: {a.draftResolutionText}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
