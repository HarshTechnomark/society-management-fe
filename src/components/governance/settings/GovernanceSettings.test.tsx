import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { GOVERNANCE_ADMIN, GOVERNANCE_MEMBER, GOVERNANCE_PREMIUM } from '@/test/governanceFixtures';
import {
  GovernanceSettingsScreen,
  hoursList,
  quorumRulesProblem,
  reminderHoursProblem,
} from './GovernanceSettingsScreen';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => {
  resetAll();
  signInAs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM);
});

const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const row = (key: string, type: string, value: unknown, rules: object = {}) => ({
  key: `governance.${key}`,
  namespace: 'governance',
  type,
  value,
  default: value,
  isDefault: true,
  version: 1,
  canEdit: true,
  requiresStepUp: false,
  requiresReason: false,
  editVia: 'SETTINGS',
  rules,
});
const RULES = {
  AGM: { rule: 'LOWER_OF', fractionBp: 3333, fixed: 20 },
  SGM: { rule: 'LOWER_OF', fractionBp: 3333, fixed: 20 },
  COMMITTEE: { rule: 'MAJORITY' },
  SUB_COMMITTEE: { rule: 'MAJORITY' },
};
const rows = () => [
  row('noticeDaysAgm', 'INT', 14, { min: 1, max: 60 }),
  row('shortNoticeCommittee', 'BOOL', false),
  row('quorumRules', 'JSON', RULES),
  row('specialMajority', 'STRING', 'TWO_THIRDS', { oneOf: ['TWO_THIRDS', 'THREE_QUARTERS'] }),
  row('meetingReminderHours', 'JSON', [24, 1]),
  row('maxDuesPaise', 'INT', 0, { min: 0, max: 10000000 }),
];

describe('Settings › Governance', () => {
  it('checks quorum rules and reminder hours (7.11)', () => {
    expect(quorumRulesProblem(RULES)).toBeNull();
    expect(quorumRulesProblem({ ...RULES, AGM: { rule: 'LOWER_OF', fractionBp: 3333 } })).toBe(
      'AGM: the number must be 1 to 10,000.',
    );
    expect(quorumRulesProblem({ ...RULES, SGM: undefined })).toBe('Choose the quorum rule for SGM.');
    expect(hoursList('48, 24, 1')).toEqual([48, 24, 1]);
    expect(hoursList('48, x')).toBe('48, x');
    expect(reminderHoursProblem([48, 24, 1])).toBeNull();
    expect(reminderHoursProblem([1, 24])).toBe('Put the largest first.');
    expect(reminderHoursProblem([48, 24, 12, 1])).toBe('Enter 1 to 3 whole numbers of hours.');
    expect(reminderHoursProblem([400])).toBe('Each value must be 1 to 336 hours.');
  });

  it('groups the settings and saves only the changed rows', async () => {
    const api = mockApi({
      'GET /society/settings': ok(rows()),
      'PATCH /society/settings': ok([
        row('noticeDaysAgm', 'INT', 21),
        row('quorumRules', 'JSON', { ...RULES, AGM: { rule: 'FIXED', fixed: 25 } }),
      ]),
    });
    wrap(<GovernanceSettingsScreen />);
    const days = await screen.findByLabelText('AGM notice (clear days)');
    expect(screen.getByRole('heading', { name: 'Quorum and majority' })).toBeInTheDocument();
    expect(screen.getByText(/That is ₹0/)).toBeInTheDocument();
    await userEvent.clear(days);
    await userEvent.type(days, '21');
    await userEvent.selectOptions(screen.getByLabelText('AGM rule'), 'FIXED');
    expect(screen.queryByLabelText('AGM share (%)')).not.toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText('AGM number'));
    await userEvent.type(screen.getByLabelText('AGM number'), '25');
    const hours = screen.getByLabelText('Meeting reminders (hours before)');
    await userEvent.clear(hours);
    await userEvent.type(hours, '1, 24');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Put the largest first.')).toBeInTheDocument();
    await userEvent.clear(hours);
    await userEvent.type(hours, '24, 1');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/society/settings')?.body).toEqual({
        changes: [
          { key: 'governance.noticeDaysAgm', value: 21, version: 1 },
          {
            key: 'governance.quorumRules',
            value: { ...RULES, AGM: { rule: 'FIXED', fixed: 25 } },
            version: 1,
          },
        ],
      }),
    );
    expect(await screen.findByText('Governance settings saved.')).toBeInTheDocument();
  });

  it('asks for a reason on requiresReason rows and retries after step-up', async () => {
    const stepUp = vi.fn(async () => true);
    const { configureApiClient } = await import('@/lib/apiClient');
    configureApiClient({ stepUp });
    const sensitive = {
      ...row('noticeDaysAgm', 'INT', 14, { min: 1, max: 60 }),
      requiresReason: true,
      requiresStepUp: true,
    };
    const api = mockApi({
      'GET /society/settings': ok([sensitive, ...rows().slice(1)]),
      'PATCH /society/settings': [err(401, 'REAUTH_REQUIRED'), ok([{ ...sensitive, value: 21, version: 2 }])],
    });
    wrap(<GovernanceSettingsScreen />);
    const days = await screen.findByLabelText('AGM notice (clear days)');
    expect(screen.getByText(/A reason is asked when you save this/)).toBeInTheDocument();
    await userEvent.clear(days);
    await userEvent.type(days, '21');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Why are you changing this?')).toBeInTheDocument();
    expect(api.last('PATCH', '/society/settings')).toBeUndefined();
    await userEvent.type(within(dialog).getByRole('textbox'), 'Bye-laws amended at the AGM');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Governance settings saved.')).toBeInTheDocument();
    expect(stepUp).toHaveBeenCalledTimes(1);
    expect(api.last('PATCH', '/society/settings')?.body).toEqual({
      changes: [{ key: 'governance.noticeDaysAgm', value: 21, version: 1 }],
      reason: 'Bye-laws amended at the AGM',
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    configureApiClient({ stepUp: null });
  });

  it('shows server field errors and is read-only without approve', async () => {
    mockApi({
      'GET /society/settings': ok(rows()),
      'PATCH /society/settings': err(400, 'VALIDATION_FAILED', [
        { field: 'governance.noticeDaysAgm', message: 'Too big: expected number to be <=60' },
      ]),
    });
    const a = wrap(<GovernanceSettingsScreen />);
    const switchEl = await screen.findByRole('switch', { name: 'Allow short notice for committee meetings' });
    await userEvent.click(switchEl);
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    const form = screen.getByRole('form', { name: 'Governance settings' });
    expect(await within(form).findByText('Enter a whole number from 1 to 60.')).toBeInTheDocument();
    a.unmount();
    signInAs(GOVERNANCE_MEMBER, GOVERNANCE_PREMIUM);
    mockApi({ 'GET /society/settings': ok(rows()) });
    wrap(<GovernanceSettingsScreen />);
    expect(await screen.findByText(/look at these settings but not change them/)).toBeInTheDocument();
    expect(screen.getByLabelText('AGM notice (clear days)')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
  });
});
