import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { DOCUMENTS_ADMIN, DOCUMENTS_AUDITOR, DOCUMENTS_PREMIUM } from '@/test/documentsFixtures';
import { CertificateSettingsScreen } from './CertificateSettingsScreen';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => {
  resetAll();
  signInAs(DOCUMENTS_ADMIN, DOCUMENTS_PREMIUM);
});

const wrap = (ui: ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const DEFAULT = {
  NOC_SALE: {
    enabled: true,
    feePaise: 0,
    duesPolicy: 'REQUIRE_CLEAR',
    requesters: 'OWNER',
    validityDays: 90,
  },
  NOC_RENT: { enabled: true, feePaise: 0, duesPolicy: 'MENTION', requesters: 'OWNER', validityDays: 90 },
  NOC_LOAN: {
    enabled: true,
    feePaise: 0,
    duesPolicy: 'REQUIRE_CLEAR',
    requesters: 'OWNER',
    validityDays: 90,
  },
  ADDRESS_PROOF: {
    enabled: true,
    feePaise: 0,
    duesPolicy: 'IGNORE',
    requesters: 'OWNER_OR_TENANT',
    validityDays: 180,
  },
  NO_DUES: { enabled: true, feePaise: 0, duesPolicy: 'REQUIRE_CLEAR', requesters: 'OWNER', validityDays: 30 },
  MEMBERSHIP: { enabled: true, feePaise: 0, duesPolicy: 'IGNORE', requesters: 'OWNER', validityDays: null },
  SHARE_DUPLICATE: {
    enabled: true,
    feePaise: 0,
    duesPolicy: 'IGNORE',
    requesters: 'OWNER',
    validityDays: null,
  },
};
const row = (key: string, value: unknown, over: object = {}) => ({
  key,
  namespace: 'certificates',
  type: typeof value === 'number' ? 'INT' : 'JSON',
  value,
  default: key === 'certificates.config' ? DEFAULT : 7,
  isDefault: false,
  version: 3,
  canEdit: true,
  requiresStepUp: false,
  requiresReason: false,
  editVia: 'SETTINGS',
  ...over,
});
// The stored value holds only NO_DUES with a fee; the other types come from the default.
const rows = (over: object = {}) => [
  row(
    'certificates.config',
    JSON.stringify({
      NO_DUES: {
        enabled: true,
        feePaise: 20000,
        duesPolicy: 'REQUIRE_CLEAR',
        requesters: 'OWNER',
        validityDays: 30,
      },
    }),
    over,
  ),
  row('certificates.feePayWithinDays', 7),
];
const card = (name: string) => screen.getByRole('group', { name });

describe('Certificates › Settings', () => {
  it('shows each type with locks and saves only what changed', async () => {
    const api = mockApi({
      'GET /society/settings': ok(rows()),
      'PATCH /society/settings': ok(rows()),
    });
    wrap(<CertificateSettingsScreen />);
    await screen.findByRole('heading', { name: 'No Dues Certificate' });
    const noDues = card('No Dues Certificate');
    expect(within(noDues).getByLabelText('Fee (₹)')).toHaveValue('200');
    expect(within(noDues).getByLabelText('Dues')).toBeDisabled();
    expect(within(card('No Objection Certificate (Sale)')).getByLabelText('Who can ask')).toBeDisabled();
    const address = card('Address Proof Certificate');
    expect(within(address).getByLabelText('Who can ask')).toBeEnabled();
    expect(within(card('Membership Certificate')).getByLabelText('Valid for (days)')).toHaveValue('');

    await userEvent.clear(within(address).getByLabelText('Fee (₹)'));
    await userEvent.type(within(address).getByLabelText('Fee (₹)'), '50000');
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await within(address).findByText('Enter ₹0 to ₹10,000.')).toBeInTheDocument();
    expect(api.last('PATCH', '/society/settings')).toBeUndefined();

    await userEvent.clear(within(address).getByLabelText('Fee (₹)'));
    await userEvent.type(within(address).getByLabelText('Fee (₹)'), '100');
    await userEvent.selectOptions(within(address).getByLabelText('Who can ask'), 'OWNER');
    await userEvent.click(within(card('Membership Certificate')).getByRole('switch'));
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    await waitFor(() => expect(api.last('PATCH', '/society/settings')).toBeDefined());
    const body = api.last('PATCH', '/society/settings')!.body as {
      changes: { key: string; value: Record<string, Record<string, unknown>>; version: number }[];
    };
    expect(body.changes).toHaveLength(1);
    expect(body.changes[0].key).toBe('certificates.config');
    expect(body.changes[0].version).toBe(3);
    expect(body.changes[0].value.ADDRESS_PROOF).toEqual({
      enabled: true,
      feePaise: 10000,
      duesPolicy: 'IGNORE',
      requesters: 'OWNER',
      validityDays: 180,
    });
    expect(body.changes[0].value.MEMBERSHIP.enabled).toBe(false);
    expect(body.changes[0].value.NO_DUES.feePaise).toBe(20000);
  });

  it('checks the fee payment days and asks a reason when the row needs one', async () => {
    const api = mockApi({
      'GET /society/settings': ok(rows({ requiresReason: true })),
      'PATCH /society/settings': ok(rows()),
    });
    wrap(<CertificateSettingsScreen />);
    const days = await screen.findByLabelText('Days to pay the fee');
    await userEvent.clear(days);
    await userEvent.type(days, '45');
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('Enter 1 to 30 days.')).toBeInTheDocument();
    await userEvent.clear(days);
    await userEvent.type(days, '10');
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/society/settings')?.body).toEqual({
        changes: [{ key: 'certificates.feePayWithinDays', value: 10, version: 3 }],
      }),
    );
    await userEvent.click(within(card('No Dues Certificate')).getByRole('switch'));
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    const modal = await screen.findByRole('dialog', { name: 'Why the change?' });
    await userEvent.type(within(modal).getByRole('textbox'), 'Committee decision');
    await userEvent.click(within(modal).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect((api.last('PATCH', '/society/settings')?.body as { reason?: string }).reason).toBe(
        'Committee decision',
      ),
    );
  });

  it('is read-only without documents.certificates.approve and shows a stale banner', async () => {
    signInAs(DOCUMENTS_AUDITOR, DOCUMENTS_PREMIUM);
    mockApi({ 'GET /society/settings': ok(rows()) });
    const a = wrap(<CertificateSettingsScreen />);
    expect(await screen.findByText(/Changing them needs/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save settings' })).toBeNull();
    expect(within(card('No Dues Certificate')).getByRole('switch')).toBeDisabled();
    a.unmount();
    signInAs(DOCUMENTS_ADMIN, DOCUMENTS_PREMIUM);
    mockApi({
      'GET /society/settings': ok(rows()),
      'PATCH /society/settings': err(409, 'STALE_VERSION'),
    });
    wrap(<CertificateSettingsScreen />);
    await userEvent.click(
      within(await screen.findByRole('group', { name: 'Membership Certificate' })).getByRole('switch'),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText(/Someone else changed these settings/)).toBeInTheDocument();
  });
});
