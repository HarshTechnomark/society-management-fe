import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  DOCUMENTS_FAMILY,
  DOCUMENTS_PREMIUM,
  DOCUMENTS_RESIDENT,
  DOCUMENTS_STARTER,
  myRuleBookRaw,
  myViolationRaw,
  pageOf,
} from '@/test/documentsFixtures';
import { MyRuleBookScreen } from './MyRuleBookScreen';
import { MyViolationScreen } from './MyViolationScreen';
import { MyViolationsScreen } from './MyViolationsScreen';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => {
  resetAll();
  signInAs(DOCUMENTS_RESIDENT, DOCUMENTS_PREMIUM);
});
const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);

describe('Rules (resident)', () => {
  it('acknowledges a rule and downloads the bye-laws', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const api = mockApi({
      'GET /me/rule-book': ok(myRuleBookRaw()),
      'POST /me/notices/140/acknowledge': ok({
        noticeId: 140,
        acknowledgedAt: '2026-12-07T05:00:00.000Z',
        revisionNo: 1,
      }),
      'GET /me/society-documents/401/download-url': ok({ url: 'https://files/bylaws', expiresAt: null }),
    });
    wrap(<MyRuleBookScreen />);
    const card = await screen.findByTestId('rule-PARKING');
    expect(within(card).getByText(/fine from ₹500/)).toBeInTheDocument();
    expect(screen.getByText('One rule asks you to confirm you have read it.')).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: 'Acknowledge' }));
    expect(await within(card).findByText(/Acknowledged on 7 Dec 2026/)).toBeInTheDocument();
    expect(api.last('POST', '/me/notices/140/acknowledge')).toBeTruthy();
    expect(screen.queryByText(/asks you to confirm/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Download' }));
    await waitFor(() => expect(open).toHaveBeenCalledWith('https://files/bylaws', '_blank', 'noopener'));
  });

  it('shows the acknowledgement date and hides bye-laws outside the plan', async () => {
    signInAs(
      DOCUMENTS_RESIDENT,
      DOCUMENTS_STARTER.filter(k => k !== 'documents.bylaws_library'),
    );
    const book = myRuleBookRaw();
    book.rules[0].acknowledgedAt = '2026-04-05T05:00:00.000Z' as never;
    mockApi({ 'GET /me/rule-book': ok(book) });
    wrap(<MyRuleBookScreen />);
    expect(await screen.findByText(/Acknowledged on 5 Apr 2026/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Bye-laws' })).toBeNull();
  });

  it('shows the error with its reference', async () => {
    mockApi({ 'GET /me/rule-book': err(500, 'INTERNAL') });
    wrap(<MyRuleBookScreen />);
    expect(await screen.findByText(/req_test/)).toBeInTheDocument();
  });
});

describe('My violations', () => {
  it('lists my violations with what is asked of me', async () => {
    mockApi({ 'GET /me/violations': ok([myViolationRaw()], 'OK', pageOf(1)) });
    wrap(<MyViolationsScreen />);
    const link = await screen.findByRole('link', { name: /Parking in allotted slots only/ });
    expect(link).toHaveAttribute('href', '/resident/violations/901');
    expect(link).toHaveTextContent('Reply by 9 Dec 2026');
  });

  it('shows the empty state', async () => {
    mockApi({ 'GET /me/violations': ok([], 'OK', pageOf(0)) });
    wrap(<MyViolationsScreen />);
    expect(await screen.findByText('Your flat has no notices or fines.')).toBeInTheDocument();
  });

  it('replies to a notice and never shows the reporter (BR-23-60)', async () => {
    const raw = {
      ...myViolationRaw(),
      reportedBy: { id: 15, name: 'Guard Ramesh' },
      suggestedFinePaise: 75000,
    };
    const api = mockApi({
      'GET /me/violations/901': [
        ok(raw),
        ok(
          myViolationRaw({
            canRespond: false,
            respondedAt: '2026-12-07T05:00:00.000Z',
            responseText: 'Guest car.',
          }),
        ),
      ],
      'POST /me/violations/901/response': ok(myViolationRaw({ canRespond: false })),
    });
    wrap(<MyViolationScreen violationId={901} />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Parking in allotted slots only' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Guard Ramesh/)).toBeNull();
    expect(screen.queryByText(/₹750/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Reply to the notice' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Your reply'), 'Guest car.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send reply' }));
    await waitFor(() =>
      expect(api.last('POST', '/me/violations/901/response')?.body).toEqual({
        text: 'Guest car.',
      }),
    );
    expect(await screen.findByRole('heading', { name: /Your reply \(/ })).toBeInTheDocument();
  });

  it('appeals a fine and links the bill; family members only read', async () => {
    const finedMe = myViolationRaw({
      status: 'FINED',
      decision: 'FINE',
      decidedOn: '2026-12-05',
      finePaise: 75000,
      invoiceId: 7001,
      invoiceNo: 'INV-2026-0412',
      fineDueOn: '2026-12-20',
      appealUntil: '2026-12-20',
      canRespond: false,
      canAppeal: true,
    });
    const api = mockApi({
      'GET /me/violations/901': ok(finedMe),
      'POST /me/violations/901/appeal': ok({ ...finedMe, status: 'APPEAL_PENDING', canAppeal: false }),
    });
    const view = wrap(<MyViolationScreen violationId={901} />);
    expect(await screen.findByRole('link', { name: 'INV-2026-0412' })).toHaveAttribute(
      'href',
      '/resident/bills/7001',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Appeal' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(
      within(dialog).getByLabelText('Why the fine should be withdrawn'),
      'It was a visiting relative.',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send appeal' }));
    await waitFor(() => expect(api.last('POST', '/me/violations/901/appeal')).toBeTruthy());
    view.unmount();

    signInAs(DOCUMENTS_FAMILY, DOCUMENTS_PREMIUM);
    wrap(<MyViolationScreen violationId={901} />);
    expect(await screen.findByRole('link', { name: 'INV-2026-0412' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Appeal' })).toBeNull();
  });
});
