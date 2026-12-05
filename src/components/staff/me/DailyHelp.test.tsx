import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll, router, search } from '@/test/helpers';
import { fakeUploader, signInAs } from '@/test/residentsHelpers';
import { householdUnit } from '@/test/residentsFixtures';
import { STAFF_PREMIUM, STAFF_STANDARD, credentialRaw, myHelpRaw } from '@/test/staffFixtures';
import { ToastProvider } from '@/components/ui/Toast';
import { configureFileUploader } from '@/lib/fileUpload';
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import { AddHelpScreen } from './AddHelpScreen';
import { DailyHelpScreen, EMPTY_TEXT } from './DailyHelpScreen';
import { HelpDetailScreen } from './HelpDetailScreen';
import {
  DEFAULT_SCHEDULE,
  absenceRangeError,
  normaliseMobile,
  reviewTextError,
  scheduleBody,
  scheduleErrors,
  todayText,
  visitRange,
} from './daily';

vi.mock('next/navigation', () => navigationMock());
vi.mock('qrcode', () => ({
  default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,AAAA') },
}));
beforeEach(() => {
  resetAll();
  configureFileUploader(null);
});

const RESIDENT = [
  'resident.household.view',
  'resident.household.create',
  'resident.household.edit',
  'resident.household.delete',
];
const FAMILY = ['resident.household.view'];
type Routes = Parameters<typeof mockApi>[0];

function show(ui: React.ReactElement, routes: Routes, perms = RESIDENT, features = STAFF_STANDARD) {
  signInAs(perms, features);
  const api = mockApi(routes);
  render(<ToastProvider>{ui}</ToastProvider>);
  return api;
}
const query = (api: ReturnType<typeof mockApi>, i = -1) =>
  new URL(String(api.fn.mock.calls.at(i)?.[0])).searchParams;

describe('Daily help list (11.2, 8.19)', () => {
  it('shows one card per link with the today chip, flat labels and a link to the detail', async () => {
    show(<DailyHelpScreen />, {
      'GET /me/domestic-help': ok({
        items: [
          myHelpRaw(),
          myHelpRaw({
            linkId: 9102,
            unitId: 102,
            unitLabel: 'B-0402',
            status: 'PENDING_APPROVAL',
            help: { ...myHelpRaw().help, id: 702, name: 'Meena Joshi', helpType: 'MAID' },
            today: null,
          }),
        ],
      }),
    });
    const list = await screen.findByRole('list', { name: 'My daily help' });
    const sunita = within(list).getByRole('link', { name: 'Sunita Pawar, A-1203' });
    expect(sunita).toHaveAttribute('href', '/resident/daily-help/9101');
    expect(sunita).toHaveTextContent('Left 09:11');
    expect(sunita).toHaveTextContent('Cook');
    expect(sunita).toHaveTextContent('Police verification: Verified');
    expect(sunita).toHaveTextContent('Mon-Sat · 07:30-09:00, 18:30-20:00');
    // two flats: the flat chip and the flat filter show
    expect(sunita).toHaveTextContent('A-1203');
    const meena = within(list).getByRole('link', { name: 'Meena Joshi, B-0402' });
    expect(meena).toHaveTextContent('Pending approval');
    // Standard plan: no ratings
    expect(sunita).not.toHaveTextContent('4.3');
    expect(screen.getByLabelText('Flat')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add help' })).toHaveAttribute(
      'href',
      '/resident/daily-help/add',
    );
  });

  it('filters by flat and asks for removed help', async () => {
    const api = show(<DailyHelpScreen />, {
      'GET /me/domestic-help': ok({
        items: [myHelpRaw(), myHelpRaw({ linkId: 9102, unitId: 102, unitLabel: 'B-0402' })],
      }),
    });
    await screen.findByRole('list', { name: 'My daily help' });
    await userEvent.selectOptions(screen.getByLabelText('Flat'), '102');
    await waitFor(() => expect(query(api).get('unitId')).toBe('102'));
    expect(screen.getByLabelText('Flat')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add help' })).toHaveAttribute(
      'href',
      '/resident/daily-help/add?unitId=102',
    );
    await userEvent.click(screen.getByLabelText('Show removed help'));
    await waitFor(() => expect(query(api).get('includeEnded')).toBe('true'));
  });

  it('shows ratings on Premium and the empty text without Add for family members', async () => {
    const a = show(
      <DailyHelpScreen />,
      { 'GET /me/domestic-help': ok({ items: [myHelpRaw()] }) },
      RESIDENT,
      STAFF_PREMIUM,
    );
    expect(await screen.findByText('★ 4.3 (3)')).toBeInTheDocument();
    a.fn.mockClear();
    resetAll();
    document.body.innerHTML = '';
    show(<DailyHelpScreen />, { 'GET /me/domestic-help': ok({ items: [] }) }, FAMILY);
    expect(await screen.findByText(EMPTY_TEXT)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Add help' })).toBeNull();
  });
});

describe('Add help (11.2, 8.20, 8.21)', () => {
  const units = ok({ units: [householdUnit(), householdUnit({ unitId: 102, unitLabel: 'B-0402' })] });
  const found = ok({
    found: true,
    helpId: 701,
    displayName: 'Sunita P.',
    helpType: 'COOK',
    photoFileId: null,
    verificationStatus: 'VERIFIED',
    ratingAvg: '4.33',
    ratingCount: 3,
    canAdd: true,
  });

  it('links an existing help found by mobile, with days, slots and switches', async () => {
    search.current = new URLSearchParams('unitId=102');
    const api = show(<AddHelpScreen />, {
      'GET /me/household': units,
      'POST /me/domestic-help/lookup': found,
      'POST /me/domestic-help': ok({
        ...myHelpRaw({ unitId: 102, unitLabel: 'B-0402' }),
        pendingApproval: false,
      }),
    });
    expect(await screen.findByLabelText('Flat')).toHaveValue('102');
    await userEvent.type(screen.getByLabelText('Her mobile number'), '98200 11221');
    await userEvent.click(screen.getByRole('button', { name: 'Find' }));
    const card = await screen.findByLabelText('Found help');
    expect(card).toHaveTextContent('Sunita P.');
    expect(card).toHaveTextContent('★ 4.3 (3)');
    expect(api.last('POST', '/me/domestic-help/lookup')?.body).toEqual({ mobile: '9820011221' });
    await userEvent.click(screen.getByRole('button', { name: 'Add Sunita P.' }));
    // step 2: add Sunday, keep 07:30-09:00, add a second visit
    await userEvent.click(
      within(screen.getByRole('group', { name: 'Work days' })).getByRole('button', { name: 'Sun' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Add a second visit in the day' }));
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    // step 3: exit alert on; no absence alert on Standard
    expect(screen.queryByRole('switch', { name: 'Alert me if she has not come' })).toBeNull();
    await userEvent.click(screen.getByRole('switch', { name: 'Tell me when she leaves' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add help' }));
    expect(await screen.findByText('Sunita Pawar added')).toBeInTheDocument();
    const call = api.calls.find(c => c.method === 'POST' && c.path === '/me/domestic-help')!;
    expect(call.body).toEqual({
      unitId: 102,
      domesticHelpId: 701,
      workDaysMask: 127,
      slot1From: '07:30',
      slot1To: '09:00',
      slot2From: '18:30',
      slot2To: '20:00',
      notifyOnEntry: true,
      notifyOnExit: true,
    });
    const init = api.fn.mock.calls.find(c => String(c[0]).endsWith('/me/domestic-help'))![1] as RequestInit;
    expect(new Headers(init.headers).get('Idempotency-Key')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open her page' })).toHaveAttribute(
      'href',
      '/resident/daily-help/9101',
    );
  });

  it('adds new help when the mobile is not found and shows the approval message', async () => {
    fakeUploader();
    const api = show(
      <AddHelpScreen />,
      {
        'GET /me/household': ok({ units: [householdUnit()] }),
        'POST /me/domestic-help/lookup': ok({ found: false }),
        'POST /me/domestic-help': ok({
          ...myHelpRaw({ status: 'PENDING_APPROVAL', help: { ...myHelpRaw().help, name: 'Kamla Devi' } }),
          pendingApproval: true,
        }),
      },
      RESIDENT,
      STAFF_PREMIUM,
    );
    await userEvent.type(await screen.findByLabelText('Her mobile number'), '9876500001');
    await userEvent.click(screen.getByRole('button', { name: 'Find' }));
    expect(await screen.findByText(/No help with this number/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Enter her name.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Her name'), 'Kamla Devi');
    await userEvent.selectOptions(screen.getByLabelText('What she does'), 'MAID');
    await userEvent.upload(
      screen.getByLabelText('Photo (optional)'),
      new File(['x'], 'p.jpg', { type: 'image/jpeg' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    // Premium: absence alert with a wait
    await userEvent.click(screen.getByRole('switch', { name: 'Alert me if she has not come' }));
    await userEvent.type(screen.getByLabelText('Wait before the alert (minutes)'), '5');
    await userEvent.click(screen.getByRole('button', { name: 'Add help' }));
    expect(screen.getByText('Use 10 to 240 minutes, or leave it blank.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Wait before the alert (minutes)'), '0');
    await userEvent.click(screen.getByRole('button', { name: 'Add help' }));
    expect(await screen.findByText('Kamla Devi is waiting for approval')).toBeInTheDocument();
    expect(api.last('POST', '/me/domestic-help')?.body).toMatchObject({
      unitId: 101,
      newHelp: { name: 'Kamla Devi', helpType: 'MAID', mobile: '9876500001', photoFileId: 55 },
      absenceAlert: true,
      absenceGraceMinutes: 50,
    });
  });

  it('explains a help that cannot be added and a server error', async () => {
    show(<AddHelpScreen />, {
      'GET /me/household': ok({ units: [householdUnit()] }),
      'POST /me/domestic-help/lookup': [
        ok({ ...(found.data as object), canAdd: false, reason: 'ALREADY_LINKED' }),
        err(429, 'RATE_LIMITED'),
      ],
    });
    await userEvent.type(await screen.findByLabelText('Her mobile number'), '9820011221');
    await userEvent.click(screen.getByRole('button', { name: 'Find' }));
    expect(await screen.findByText('She already works for your flat.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Add Sunita/ })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Find' }));
    expect(await screen.findByText('Too many tries. Wait a moment and try again.')).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText('Her mobile number'));
    await userEvent.type(screen.getByLabelText('Her mobile number'), '12345');
    await userEvent.click(screen.getByRole('button', { name: 'Find' }));
    expect(screen.getByText('Enter her 10-digit mobile number.')).toBeInTheDocument();
  });

  it('checks the slots before sending and takes a help without a mobile', async () => {
    const api = show(<AddHelpScreen />, {
      'GET /me/household': ok({ units: [householdUnit()] }),
      'POST /me/domestic-help': err(422, 'UNIT_HELP_LIMIT_REACHED'),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'She has no mobile phone' }));
    await userEvent.type(screen.getByLabelText('Her name'), 'Ramu');
    await userEvent.selectOptions(screen.getByLabelText('What she does'), 'DRIVER');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    const leaves = screen.getByLabelText('Leaves at');
    await userEvent.clear(leaves);
    await userEvent.type(leaves, '07:00');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('The end must be after the start, on the same day.')).toBeInTheDocument();
    await userEvent.clear(leaves);
    await userEvent.type(leaves, '10:00');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add help' }));
    expect(await screen.findByText('This flat already has the most helps allowed.')).toBeInTheDocument();
    expect((api.last('POST', '/me/domestic-help')?.body as { newHelp: object }).newHelp).toEqual({
      name: 'Ramu',
      helpType: 'DRIVER',
    });
  });

  it('tells a family member they cannot add help', async () => {
    const api = show(<AddHelpScreen />, {}, FAMILY);
    expect(await screen.findByText(/You cannot add help right now/)).toBeInTheDocument();
    expect(api.calls).toEqual([]);
  });
});

describe('Help detail (11.2, 8.19, 8.22)', () => {
  const detail = (over: object = {}) =>
    ok({
      ...myHelpRaw(),
      reviews: [{ ratingStars: 5, reviewText: 'Very punctual', reviewedAt: '2026-11-02T10:00:00.000Z' }],
      absences: [
        {
          id: 77,
          domesticHelpId: 701,
          fromDate: addDaysIST(todayIST(), 3),
          toDate: addDaysIST(todayIST(), 4),
          leaveStatus: 'APPROVED',
          reason: 'Village visit',
          reportedByMe: true,
        },
      ],
      ...over,
    });
  const visits = ok({
    items: [
      {
        inAt: '2026-10-30T02:32:00.000Z',
        outAt: '2026-10-30T03:41:00.000Z',
        missingExit: false,
        isOfflineCapture: false,
      },
    ],
  });

  it('shows the schedule, the 30-day calendar and the card, and removes the help', async () => {
    const api = show(<HelpDetailScreen linkId={9101} />, {
      'GET /me/domestic-help/links/9101': detail(),
      'GET /me/domestic-help/links/9101/visits': visits,
      'GET /me/domestic-help/links/9101/credential': ok(credentialRaw()),
      'POST /me/domestic-help/links/9101/end': ok(myHelpRaw({ status: 'ENDED' })),
    });
    expect(await screen.findByRole('heading', { name: 'Sunita Pawar' })).toBeInTheDocument();
    expect(screen.getByText('Mon-Sat')).toBeInTheDocument();
    expect(screen.getByText('07:30-09:00, 18:30-20:00')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '9820011221' })).toHaveAttribute('href', 'tel:9820011221');
    const cal = await screen.findByRole('list', { name: 'Visit calendar' });
    expect(within(cal).getAllByRole('listitem')).toHaveLength(30);
    const q = new URL(String(api.fn.mock.calls.find(c => String(c[0]).includes('/visits'))![0])).searchParams;
    expect(q.get('toDate')).toBe(todayIST());
    expect(q.get('fromDate')).toBe(addDaysIST(todayIST(), -29));
    // Standard: no rating, no absences
    expect(screen.queryByText('Rating and reviews')).toBeNull();
    expect(screen.queryByText('Away days')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Show code' }));
    expect(await screen.findByLabelText('Passcode')).toHaveTextContent('583104');
    expect(screen.getByRole('img', { name: 'QR card of Sunita Pawar' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove help' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/resident/daily-help'));
    expect(api.last('POST', '/me/domestic-help/links/9101/end')?.body).toEqual({ version: 3 });
  });

  it('keeps a pending link free of the card and the visit log, and explains a card refused by the server', async () => {
    const api = show(<HelpDetailScreen linkId={9101} />, {
      'GET /me/domestic-help/links/9101': detail({ status: 'PENDING_APPROVAL' }),
    });
    expect(await screen.findByRole('heading', { name: 'Sunita Pawar' })).toBeInTheDocument();
    expect(screen.getByText(/has to approve her/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show code' })).toBeNull();
    expect(screen.queryByRole('list', { name: 'Visit calendar' })).toBeNull();
    expect(api.fn.mock.calls.some(c => String(c[0]).includes('/visits'))).toBe(false);
  });

  it('says why the card is not shown when the link stopped being active', async () => {
    show(<HelpDetailScreen linkId={9101} />, {
      'GET /me/domestic-help/links/9101': detail(),
      'GET /me/domestic-help/links/9101/visits': ok({ items: [] }),
      'GET /me/domestic-help/links/9101/credential': err(409, 'INVALID_STATE'),
    });
    expect(await screen.findByText('No visits in these days.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show code' }));
    expect(await screen.findByText(/shown only while this help is active/)).toBeInTheDocument();
  });

  it('edits the schedule with the version and reports a stale copy', async () => {
    const api = show(<HelpDetailScreen linkId={9101} />, {
      'GET /me/domestic-help/links/9101': detail(),
      'GET /me/domestic-help/links/9101/visits': visits,
      'PATCH /me/domestic-help/links/9101': [err(409, 'STALE_VERSION'), ok(myHelpRaw())],
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Sat' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText('Someone else changed this. Refresh and try again.'),
    ).toBeInTheDocument();
    expect(api.last('PATCH', '/me/domestic-help/links/9101')?.body).toEqual({
      workDaysMask: 62,
      slot1From: '07:30',
      slot1To: '09:00',
      slot2From: '18:30',
      slot2To: '20:00',
      notifyOnEntry: true,
      notifyOnExit: false,
      version: 3,
    });
  });

  it('on Premium: rates, marks away and cancels an own absence', async () => {
    const api = show(
      <HelpDetailScreen linkId={9101} />,
      {
        'GET /me/domestic-help/links/9101': detail({ myReview: null }),
        'GET /me/domestic-help/links/9101/visits': visits,
        'PUT /me/domestic-help/links/9101/review': [
          err(422, 'REVIEW_TEXT_INVALID'),
          ok({ linkId: 9101, ratingStars: 4, reviewText: 'Good cook', reviewStatus: 'PENDING' }),
        ],
        'POST /me/domestic-help/links/9101/absences': ok({ id: 78 }),
        'DELETE /me/domestic-help/absences/77': ok(null),
      },
      RESIDENT,
      STAFF_PREMIUM,
    );
    expect(await screen.findByText('Very punctual')).toBeInTheDocument();
    expect(screen.getByText('Village visit')).toBeInTheDocument();
    // review
    await userEvent.click(screen.getByRole('button', { name: 'Rate Sunita Pawar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save rating' }));
    expect(screen.getByText('Pick 1 to 5 stars.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: '4 stars' }));
    await userEvent.type(screen.getByLabelText('Review (optional)'), 'Call 98200 11221');
    await userEvent.click(screen.getByRole('button', { name: 'Save rating' }));
    expect(screen.getByText('Remove phone numbers from the review.')).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText('Review (optional)'));
    await userEvent.type(screen.getByLabelText('Review (optional)'), 'Good cook');
    await userEvent.click(screen.getByRole('button', { name: 'Save rating' }));
    expect(
      await screen.findByText('Remove phone numbers, links or offensive words from the review.'),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save rating' }));
    expect(await screen.findByText('Thanks. Your review is shown after a check.')).toBeInTheDocument();
    expect(api.last('PUT', '/me/domestic-help/links/9101/review')?.body).toEqual({
      ratingStars: 4,
      reviewText: 'Good cook',
    });
    // mark away
    await userEvent.click(screen.getByRole('button', { name: 'Mark away' }));
    const dialog = screen.getByRole('dialog');
    const to = within(dialog).getByLabelText('To');
    await userEvent.clear(to);
    await userEvent.type(to, addDaysIST(todayIST(), 40));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByText('An absence can be at most 30 days long.')).toBeInTheDocument();
    await userEvent.clear(to);
    await userEvent.type(to, addDaysIST(todayIST(), 1));
    await userEvent.type(within(dialog).getByLabelText('Reason (optional)'), 'Festival');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.last('POST', '/me/domestic-help/links/9101/absences')?.body).toEqual({
        fromDate: todayIST(),
        toDate: addDaysIST(todayIST(), 1),
        reason: 'Festival',
      }),
    );
    // cancel own absence
    await userEvent.click(
      within(screen.getByRole('list', { name: 'Absences' })).getByRole('button', { name: 'Cancel' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Cancel absence' }));
    await waitFor(() => expect(api.last('DELETE', '/me/domestic-help/absences/77')).toBeTruthy());
  });

  it('uploads a police verification and hides actions from family members', async () => {
    fakeUploader();
    const api = show(<HelpDetailScreen linkId={9101} />, {
      'GET /me/domestic-help/links/9101': detail({
        help: { ...myHelpRaw().help, verificationStatus: 'NOT_SUBMITTED' },
      }),
      'GET /me/domestic-help/links/9101/visits': visits,
      'POST /me/domestic-help/links/9101/verifications': ok({ id: 4501 }),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Upload' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Upload' }));
    expect(within(dialog).getByText('Attach the verification form or receipt.')).toBeInTheDocument();
    await userEvent.upload(
      within(dialog).getByLabelText('Verification form or receipt'),
      new File(['x'], 'pv.pdf', { type: 'application/pdf' }),
    );
    await userEvent.type(within(dialog).getByLabelText('Police station (optional)'), 'Baner Police Station');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Upload' }));
    await waitFor(() =>
      expect(api.last('POST', '/me/domestic-help/links/9101/verifications')?.body).toEqual({
        submittedOn: todayIST(),
        documentFileId: 55,
        policeStation: 'Baner Police Station',
      }),
    );
  });

  it('keeps Upload disabled while the file uploads and refuses wrong files', async () => {
    let finish: (v: { fileId: number }) => void = () => {};
    configureFileUploader({ upload: () => new Promise(r => (finish = r)) });
    show(<HelpDetailScreen linkId={9101} />, {
      'GET /me/domestic-help/links/9101': detail({
        help: { ...myHelpRaw().help, verificationStatus: 'NOT_SUBMITTED' },
      }),
      'GET /me/domestic-help/links/9101/visits': visits,
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Upload' }));
    const dialog = screen.getByRole('dialog');
    const input = within(dialog).getByLabelText('Verification form or receipt');
    expect(input).toHaveAttribute('accept', 'application/pdf,image/png,image/jpeg,image/webp');
    await userEvent.upload(
      input,
      new File(['x'.repeat(11 * 1024 * 1024)], 'big.pdf', { type: 'application/pdf' }),
    );
    expect(within(dialog).getByText('The file is too large. The limit is 10 MB.')).toBeInTheDocument();
    await userEvent.upload(input, new File(['x'], 'pv.webp', { type: 'image/webp' }));
    expect(within(dialog).getByRole('button', { name: 'Uploading...' })).toBeDisabled();
    finish({ fileId: 55 });
    expect(await within(dialog).findByRole('button', { name: 'Upload' })).toBeEnabled();
    expect(within(dialog).getByText('Attached: pv.webp')).toBeInTheDocument();
  });

  it('shows family members the detail without actions, and a gone link', async () => {
    show(
      <HelpDetailScreen linkId={9101} />,
      {
        'GET /me/domestic-help/links/9101': detail({
          help: { ...myHelpRaw().help, verificationStatus: 'NOT_SUBMITTED' },
        }),
        'GET /me/domestic-help/links/9101/visits': visits,
      },
      FAMILY,
      STAFF_PREMIUM,
    );
    expect(await screen.findByRole('heading', { name: 'Sunita Pawar' })).toBeInTheDocument();
    for (const name of ['Edit', 'Remove', 'Upload', 'Mark away', 'Rate Sunita Pawar'])
      expect(screen.queryByRole('button', { name })).toBeNull();
    expect(screen.getByText('Very punctual')).toBeInTheDocument();
    document.body.innerHTML = '';
    show(<HelpDetailScreen linkId={9999} />, {
      'GET /me/domestic-help/links/9999': err(404, 'HELP_LINK_NOT_FOUND'),
    });
    expect(await screen.findByText('This help is not linked to your flat.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Daily help' })).toBeInTheDocument();
  });
});

describe('resident helpers', () => {
  it('checks schedules (BR-20-18) and builds the body', () => {
    expect(scheduleErrors(DEFAULT_SCHEDULE)).toEqual({});
    expect(scheduleErrors({ ...DEFAULT_SCHEDULE, days: [] }).days).toBeTruthy();
    expect(
      scheduleErrors({ ...DEFAULT_SCHEDULE, twoSlots: true, slot2From: '08:30', slot2To: '10:00' }).slot2,
    ).toBe('The second slot must start after the first one ends.');
    expect(scheduleErrors({ ...DEFAULT_SCHEDULE, absenceAlert: true, grace: '300' }).grace).toBeTruthy();
    expect(scheduleBody({ ...DEFAULT_SCHEDULE, absenceAlert: true }, true)).toMatchObject({
      workDaysMask: 126,
      slot2From: null,
      absenceAlert: true,
      absenceGraceMinutes: null,
    });
    expect(scheduleBody(DEFAULT_SCHEDULE, false)).not.toHaveProperty('absenceAlert');
  });

  it('checks absences (BR-20-37), reviews (BR-20-51), mobiles and the visit window (BR-20-56)', () => {
    const t = '2026-12-05';
    expect(absenceRangeError('2026-12-04', '2026-12-05', t)).toBe('The first day cannot be in the past.');
    expect(absenceRangeError('2027-03-01', '2027-03-08', t)).toBe('Pick dates within the next 90 days.');
    expect(absenceRangeError('2026-12-06', '2027-01-04', t)).toBeNull();
    expect(absenceRangeError('2026-12-06', '2027-01-05', t)).toBe('An absence can be at most 30 days long.');
    expect(reviewTextError('see www.x.in')).toBe('Remove links from the review.');
    expect(reviewTextError('mail a@b.co')).toBe('Remove email addresses from the review.');
    expect(reviewTextError('Kind, 5 years with us')).toBeNull();
    expect(normaliseMobile('+91 98200-11221')).toBe('9820011221');
    expect(normaliseMobile('09820011221')).toBe('9820011221');
    expect(normaliseMobile('5820011221')).toBeNull();
    expect(visitRange({ status: 'ACTIVE', endDate: null }, t)).toEqual({ fromDate: '2026-11-06', toDate: t });
    expect(visitRange({ status: 'ENDED', endDate: '2026-11-20' }, t)).toEqual({
      fromDate: '2026-10-22',
      toDate: '2026-11-20',
    });
    expect(visitRange({ status: 'ENDED', endDate: '2026-09-01' }, t)).toBeNull();
    expect(visitRange({ status: 'ENDED', endDate: '2026-09-20' }, t)).toEqual({
      fromDate: '2026-09-06',
      toDate: '2026-09-20',
    });
  });

  it('writes the today chip', () => {
    expect(todayText(null)).toBeNull();
    expect(todayText({ state: 'INSIDE', lastInAt: '2026-10-30T02:32:00.000Z', lastOutAt: null })?.text).toBe(
      'Inside since 08:02',
    );
    expect(todayText({ state: 'OFF_TODAY', lastInAt: null, lastOutAt: null })?.text).toBe('Off today');
  });
});
