import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll, router, search } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  GOVERNANCE_OWNER,
  GOVERNANCE_PREMIUM,
  GOVERNANCE_TENANT,
  myMeetingDetailRaw,
  myMeetingRaw,
  pageOf,
  resolutionRaw,
} from '@/test/governanceFixtures';
import { MyMeetingScreen } from './MyMeetingScreen';
import { MyMeetingsScreen } from './MyMeetingsScreen';
import { tokenFromQr } from './meShared';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => resetAll());

type Routes = Parameters<typeof mockApi>[0];
function detail(routes: Routes, perms = GOVERNANCE_OWNER) {
  signInAs(perms, GOVERNANCE_PREMIUM);
  const api = mockApi(routes);
  render(<MyMeetingScreen meetingId={41} />);
  return api;
}
const listQuery = (api: ReturnType<typeof mockApi>) =>
  new URL(String([...api.fn.mock.calls].reverse()[0][0])).searchParams;

describe('My meetings list (11.2)', () => {
  it('shows upcoming meetings with my RSVP, then the past ones', async () => {
    signInAs(GOVERNANCE_OWNER, GOVERNANCE_PREMIUM);
    const api = mockApi({
      'GET /me/meetings': [
        ok([myMeetingRaw({ myRsvp: 'YES' })], 'OK', pageOf(1)),
        ok(
          [
            myMeetingRaw({
              id: 40,
              title: 'Committee meeting October',
              status: 'CLOSED',
              myAttendance: 'PRESENT',
              minutesStatus: 'APPROVED',
            }),
          ],
          'OK',
          pageOf(1),
        ),
      ],
    });
    render(<MyMeetingsScreen />);
    const row = await screen.findByRole('link', { name: /Annual general meeting 2026/ });
    expect(row).toHaveAttribute('href', '/resident/meetings/41');
    expect(within(row).getByText('Attending')).toBeInTheDocument();
    expect(within(row).getByText('Notice issued')).toBeInTheDocument();
    expect(listQuery(api).get('status')).toBe('PUBLISHED,IN_PROGRESS');

    await userEvent.setup().click(screen.getByRole('tab', { name: 'Past' }));
    const past = await screen.findByRole('link', { name: /Committee meeting October/ });
    expect(within(past).getByText('Present')).toBeInTheDocument();
    expect(within(past).getByText('Minutes available')).toBeInTheDocument();
    expect(listQuery(api).get('status')).toBe('CLOSED,ADJOURNED,CANCELLED');
  });

  it('has an empty state', async () => {
    signInAs(GOVERNANCE_OWNER, GOVERNANCE_PREMIUM);
    mockApi({ 'GET /me/meetings': ok([], 'OK', pageOf(0)) });
    render(<MyMeetingsScreen />);
    expect(await screen.findByText('No upcoming meetings')).toBeInTheDocument();
  });
});

describe('My meeting (11.2, 8.3)', () => {
  it('shows the notice, agenda and lets me reply', async () => {
    const api = detail({
      'GET /me/meetings/41': [
        ok(myMeetingDetailRaw()),
        ok(myMeetingDetailRaw({ myAttendee: { rsvp: 'NO' } })),
      ],
      'PUT /me/meetings/41/rsvp': ok(myMeetingRaw({ myRsvp: 'NO' })),
    });
    expect(await screen.findByRole('heading', { name: 'Annual general meeting 2026' })).toBeInTheDocument();
    expect(screen.getByText('Clubhouse hall')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Documents' })).toHaveAttribute('href', '/resident/documents');
    const agenda = screen.getByRole('list', { name: 'Agenda' });
    expect(within(agenda).getByText('1. Adopt the audited accounts for 2025-26')).toBeInTheDocument();
    expect(within(agenda).getByText(/Proposed ordinary resolution/)).toBeInTheDocument();
    const rsvp = screen.getByRole('group', { name: 'RSVP' });
    expect(within(rsvp).getByRole('button', { name: 'Attending' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.setup().click(within(rsvp).getByRole('button', { name: 'Not attending' }));
    expect(await screen.findByText('Your reply is saved.')).toBeInTheDocument();
    expect(api.last('PUT', '/me/meetings/41/rsvp')?.body).toEqual({ rsvp: 'NO' });
    await waitFor(() =>
      expect(within(rsvp).getByRole('button', { name: 'Not attending' })).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    );
  });

  it('hides RSVP and proxy from a tenant with view only', async () => {
    detail({ 'GET /me/meetings/41': ok(myMeetingDetailRaw()) }, GOVERNANCE_TENANT);
    await screen.findByRole('heading', { name: 'Annual general meeting 2026' });
    expect(screen.queryByRole('group', { name: 'RSVP' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Appoint proxy' })).toBeNull();
  });

  it('checks in with the venue QR token from the URL and drops it from the URL', async () => {
    search.current = new URLSearchParams('t=tok_abc');
    const live = myMeetingDetailRaw({ status: 'IN_PROGRESS' });
    const api = detail({
      'GET /me/meetings/41': [ok(live), ok({ ...live, myAttendee: { attendance: 'PRESENT' } })],
      'POST /me/meetings/41/check-in': ok({ attendance: 'PRESENT', checkedInAt: '2026-11-30T05:31:00.000Z' }),
    });
    expect(await screen.findByText('You are checked in.')).toBeInTheDocument();
    expect(api.last('POST', '/me/meetings/41/check-in')?.body).toEqual({ token: 'tok_abc' });
    expect(router.replace).toHaveBeenCalledWith('/resident/meetings/41');
    expect(await screen.findByText('You are marked present.')).toBeInTheDocument();
    expect(api.calls.filter(c => c.path.endsWith('/check-in'))).toHaveLength(1);
  });

  it('says so when the QR code has expired', async () => {
    search.current = new URLSearchParams('token=old');
    detail({
      'GET /me/meetings/41': ok(myMeetingDetailRaw({ status: 'IN_PROGRESS' })),
      'POST /me/meetings/41/check-in': err(422, 'QR_TOKEN_INVALID'),
    });
    expect(await screen.findByText(/This QR code has expired/)).toBeInTheDocument();
  });

  it('joins an online meeting and shows the link', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const live = myMeetingDetailRaw({ status: 'IN_PROGRESS', mode: 'ONLINE', onlineLink: null });
    const api = detail({
      'GET /me/meetings/41': ok(live),
      'POST /me/meetings/41/join': ok({ onlineLink: 'https://meet.example.com/sky-agm' }),
    });
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Join online' }));
    await waitFor(() =>
      expect(open).toHaveBeenCalledWith('https://meet.example.com/sky-agm', '_blank', 'noopener'),
    );
    expect(screen.getByRole('link', { name: 'https://meet.example.com/sky-agm' })).toBeInTheDocument();
    expect(api.last('POST', '/me/meetings/41/join')).toBeTruthy();
    open.mockRestore();
  });

  it('appoints a proxy, shows the server refusal, then withdraws it', async () => {
    const pending = myMeetingDetailRaw({
      myAttendee: {
        id: 801,
        rsvp: 'NO',
        proxyStatus: 'PENDING_VERIFICATION',
        proxyHolderName: 'Rahul Mehta',
      },
    });
    const api = detail({
      'GET /me/meetings/41': [ok(myMeetingDetailRaw()), ok(pending), ok(myMeetingDetailRaw())],
      'POST /me/meetings/41/proxy': [
        err(422, 'PROXY_DEADLINE_PASSED'),
        ok({ proxyStatus: 'PENDING_VERIFICATION' }),
      ],
      'DELETE /me/meetings/41/proxy': ok(null),
      'GET /me/governance/people': ok([{ userId: 205, name: 'Rahul Mehta', unitLabel: 'A-205' }]),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Appoint proxy' }));
    expect(screen.getByText('Choose the person who will hold your proxy.')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Proxy holder/), 'Ra');
    await user.click(await screen.findByRole('button', { name: /Rahul Mehta/ }));
    expect(api.fn.mock.calls.map(c => String(c[0])).find(u => u.includes('/me/governance/people'))).toContain(
      'purpose=MEETING_PROXY&refId=41',
    );
    await user.click(screen.getByRole('button', { name: 'Appoint proxy' }));
    expect(await screen.findByText('The deadline for proxies has passed.')).toBeInTheDocument();
    expect(api.last('POST', '/me/meetings/41/proxy')?.body).toEqual({ holderUserId: 205 });
    await user.click(screen.getByRole('button', { name: 'Appoint proxy' }));
    expect(await screen.findByText('Proxy to verify')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Withdraw proxy' }));
    await waitFor(() => expect(api.last('DELETE', '/me/meetings/41/proxy')).toBeTruthy());
  });

  it('shows resolutions and the minutes of a closed meeting', async () => {
    detail({
      'GET /me/meetings/41': ok(
        myMeetingDetailRaw({
          status: 'CLOSED',
          minutesStatus: 'APPROVED',
          resolutions: [
            resolutionRaw(),
            {
              id: 92,
              resolutionNo: 'RES/2026-27/000004',
              resolutionKind: 'ORDINARY',
              text: 'Repaint the lobby.',
              status: 'PASSED',
              decidedAt: '2026-12-01T06:00:00.000Z',
            },
          ],
          minutes: {
            text: '# Minutes\nThe meeting began at **11:00**.\n\n## Attendance\n- Present: Chair\n<script>x</script>',
            documentId: 3390,
          },
        }),
      ),
    });
    expect(await screen.findByText('RES/2026-27/000003')).toBeInTheDocument();
    expect(screen.getByText('For 31 · Against 9 · Abstain 4')).toBeInTheDocument();
    // counts absent from the BE: no "For 0 · Against 0" line (browser test bug 5)
    expect(screen.getByText('Repaint the lobby.')).toBeInTheDocument();
    expect(screen.getAllByText(/^For \d+ · Against/)).toHaveLength(1);
    // minutes render the Markdown subset, never raw HTML (browser test bug 4)
    expect(screen.getByRole('heading', { name: 'Attendance' })).toBeInTheDocument();
    expect(screen.getByText('11:00').tagName).toBe('STRONG');
    expect(screen.getByText('Present: Chair').tagName).toBe('LI');
    expect(screen.getByText(/<script>x<\/script>/)).toBeInTheDocument();
    expect(screen.queryByText(/^# Minutes/)).toBeNull();
    expect(screen.getByText(/The meeting began at/)).toBeInTheDocument();
    expect(screen.getByText(/signed minutes PDF/)).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'RSVP' })).toBeNull();
  });

  it('shows a not found meeting with its reference', async () => {
    detail({ 'GET /me/meetings/41': err(404, 'MEETING_NOT_FOUND') });
    expect(await screen.findByText('This meeting was not found.')).toBeInTheDocument();
    expect(screen.getByText('req_test')).toBeInTheDocument();
  });

  it('reads the token out of a scanned QR URL', () => {
    expect(tokenFromQr('https://app.example.in/m/41?t=abc_1')).toBe('abc_1');
    expect(tokenFromQr(' raw-token ')).toBe('raw-token');
  });
});

describe('venue QR address (BE README Q-FE2)', () => {
  it('renders the meeting screen for /resident/meetings/<id>/check-in and refuses a bad id', async () => {
    const { default: CheckIn } =
      await import('@/app/(resident)/resident/community/meetings/[meetingId]/check-in/page');
    await expect(CheckIn({ params: Promise.resolve({ meetingId: 'x1' }) })).rejects.toThrow();
    const el = await CheckIn({ params: Promise.resolve({ meetingId: '41' }) });
    expect((el.props as { children: { props: { meetingId: number } } }).children.props.meetingId).toBe(41);
  });
});
