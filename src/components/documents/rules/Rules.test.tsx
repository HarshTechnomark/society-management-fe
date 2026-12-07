import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { setMe } from '@/lib/auth';
import { err, mockApi, navigationMock, ok, resetAll, router, sampleMe } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  DOCUMENTS_ADMIN,
  DOCUMENTS_AUDITOR,
  DOCUMENTS_PREMIUM,
  pageOf,
  ruleRaw,
  ruleSummaryRaw,
} from '@/test/documentsFixtures';
import { RuleBookScreen, ruleQuery } from './RuleBookScreen';
import { RuleEditorScreen } from './RuleEditorScreen';
import { createBody, emptyRuleForm, patchBody, ruleErrors, ruleFormOf, type RuleForm } from './ruleForm';
import { mapRule } from '@/services/documentsMappers';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => {
  resetAll();
  signInAs(DOCUMENTS_ADMIN, DOCUMENTS_PREMIUM);
});

const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const draftRaw = (over: Record<string, unknown> = {}) =>
  ruleRaw({
    id: 82,
    versionNo: 2,
    status: 'DRAFT',
    effectiveFrom: null,
    publishedAt: null,
    publishedBy: null,
    ackNoticeId: null,
    version: 1,
    ...over,
  });

const pets = (over: Partial<RuleForm> = {}): RuleForm => ({
  ...emptyRuleForm(),
  ruleKey: 'PETS_LEASH',
  title: 'Pets on a leash',
  category: 'PETS',
  body: 'Keep pets on a leash in all common areas.',
  isFineable: true,
  defaultFine: '500',
  maxFine: '2000',
  escalation: [
    { offenceNo: '2', multiplierPercent: '150' },
    { offenceNo: '3', multiplierPercent: '200' },
  ],
  ...over,
});

describe('rule form (BR-23-46)', () => {
  it('accepts a good rule and builds the bodies in paise', () => {
    expect(ruleErrors(pets(), true)).toEqual({});
    expect(createBody(pets())).toMatchObject({
      ruleKey: 'PETS_LEASH',
      isFineable: true,
      defaultFinePaise: 50000,
      maxFinePaise: 200000,
      escalation: [
        { offenceNo: 2, multiplierPercent: 150 },
        { offenceNo: 3, multiplierPercent: 200 },
      ],
    });
    const plain = patchBody(pets({ isFineable: false }), 4);
    expect(plain).toMatchObject({ version: 4, defaultFinePaise: 0, maxFinePaise: 0, escalation: [] });
    expect(plain).not.toHaveProperty('ruleKey');
  });

  it('names each problem with the API field key', () => {
    const e = ruleErrors(
      pets({
        ruleKey: 'pets',
        title: 'P',
        body: '<b>short</b> but long enough',
        defaultFine: '3000',
        maxFine: '2000',
        escalation: [
          { offenceNo: '3', multiplierPercent: '150' },
          { offenceNo: '2', multiplierPercent: '50' },
        ],
      }),
      true,
    );
    expect(Object.keys(e).sort()).toEqual(
      [
        'body',
        'escalation.1.multiplierPercent',
        'escalation.1.offenceNo',
        'maxFinePaise',
        'ruleKey',
        'title',
      ].sort(),
    );
    expect(e.maxFinePaise).toMatch(/cannot be less/);
    expect(ruleErrors(pets({ ruleKey: 'pets' }), false).ruleKey).toBeUndefined();
  });

  it('reads a version back into the form', () => {
    const f = ruleFormOf(mapRule(ruleRaw()));
    expect(f).toMatchObject({ defaultFine: '500', maxFine: '2000', firstOffenceWarning: true });
    expect(f.escalation.map(s => s.offenceNo)).toEqual(['2', '3']);
  });

  it('builds the list query', () => {
    expect(ruleQuery('', '', '  ', 1)).toEqual({ page: 1, limit: 20 });
    expect(ruleQuery('DRAFT', 'PETS', ' leash ', 2)).toEqual({
      page: 2,
      limit: 20,
      status: 'DRAFT',
      category: 'PETS',
      q: 'leash',
    });
  });
});

describe('Rule book', () => {
  it('lists rules with published and draft versions and open violations', async () => {
    mockApi({ 'GET /rules': ok([ruleSummaryRaw()], 'OK', pageOf(1)) });
    wrap(<RuleBookScreen />);
    const table = await screen.findByRole('table', { name: 'Rules' });
    expect(within(table).getByRole('link', { name: 'Parking in allotted slots only' })).toHaveAttribute(
      'href',
      '/admin/rules/81',
    );
    expect(within(table).getByRole('link', { name: 'Version 2' })).toHaveAttribute('href', '/admin/rules/82');
    expect(within(table).getByText(/Version 1, from 1 Apr 2026/)).toBeInTheDocument();
    // Published v1 with a draft v2: the row reads published, with the draft tagged.
    expect(
      within(table)
        .getAllByText('Published')
        .some(e => e.tagName !== 'TH'),
    ).toBe(true);
    expect(within(table).getByText('Draft v2')).toBeInTheDocument();
    expect(within(table).getByRole('link', { name: '1' })).toHaveAttribute(
      'href',
      '/admin/rules/violations?ruleKey=PARKING',
    );
    expect(screen.getByRole('link', { name: 'New rule' })).toHaveAttribute('href', '/admin/rules/new');
  });

  it('filters, shows the empty state and hides New rule without create', async () => {
    signInAs(DOCUMENTS_AUDITOR, DOCUMENTS_PREMIUM);
    const api = mockApi({ 'GET /rules': ok([], 'OK', pageOf(0)) });
    wrap(<RuleBookScreen />);
    expect(await screen.findByText('No rules yet')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New rule' })).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText('Category'), 'PETS');
    expect(await screen.findByText('Nothing here')).toBeInTheDocument();
    expect(api.fn.mock.calls.at(-1)?.[0]).toContain('category=PETS');
  });

  it('shows the error with its reference', async () => {
    mockApi({ 'GET /rules': err(500, 'INTERNAL') });
    wrap(<RuleBookScreen />);
    expect(await screen.findByText(/req_test/)).toBeInTheDocument();
  });
});

describe('Rule editor', () => {
  it('creates a draft and opens it', async () => {
    const api = mockApi({ 'POST /rules': ok(draftRaw({ id: 90, ruleKey: 'PETS_LEASH', versionNo: 1 })) });
    wrap(<RuleEditorScreen />);
    expect(screen.getByRole('heading', { level: 1, name: 'New rule' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findAllByText('Use 3 to 150 characters.')).toHaveLength(1);
    expect(api.calls).toHaveLength(0);
    await userEvent.type(screen.getByLabelText('Rule key'), 'pets_leash');
    await userEvent.type(screen.getByLabelText('Title'), 'Pets on a leash');
    await userEvent.selectOptions(screen.getByLabelText('Category'), 'PETS');
    await userEvent.type(screen.getByLabelText('Rule text'), 'Keep pets on a leash in common areas.');
    await userEvent.click(screen.getByLabelText('Breaking this rule can be fined'));
    await userEvent.type(screen.getByLabelText('Usual fine (₹)'), '500');
    await userEvent.type(screen.getByLabelText('Largest fine allowed (₹)'), '2000');
    await userEvent.click(screen.getByRole('button', { name: 'Add a step' }));
    expect(screen.getByTestId('fine-preview')).toHaveTextContent('Offence 2 and later: ₹750');
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/admin/rules/90'));
    expect(api.last('POST', '/rules')?.body).toMatchObject({
      ruleKey: 'PETS_LEASH',
      category: 'PETS',
      defaultFinePaise: 50000,
      maxFinePaise: 200000,
      escalation: [{ offenceNo: 2, multiplierPercent: 150 }],
    });
  });

  it('shows a published rule with the fine preview, history and acknowledgements', async () => {
    mockApi({
      'GET /rules/81': ok(ruleRaw()),
      'GET /rules/81/ack-summary': ok({ noticeId: 140, audience: 72, acknowledged: 18 }),
    });
    wrap(<RuleEditorScreen ruleId={81} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Parking in allotted slots only' }));
    expect(screen.getByTestId('rule-body')).toHaveTextContent('Park only in your allotted slot.');
    const preview = screen.getByTestId('fine-preview');
    expect(preview).toHaveTextContent('Offence 1: a warning');
    expect(preview).toHaveTextContent('Offence 2 and later: ₹750');
    expect(preview).toHaveTextContent('Offence 3 and later: ₹1,000');
    expect(await screen.findByTestId('ack-progress')).toHaveTextContent(
      '18 of 72 members acknowledged (25 %)',
    );
    expect(screen.getByRole('link', { name: 'Version 2' })).toHaveAttribute('href', '/admin/rules/82');
    // A standard rule has no Retire; a draft already exists, so no New version.
    expect(screen.queryByRole('button', { name: 'Retire' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'New version' })).toBeNull();
  });

  it('retires a published rule with a reason and makes a new version', async () => {
    const api = mockApi({
      'GET /rules/81': ok(ruleRaw({ isSystem: false, history: [] })),
      'GET /rules/81/ack-summary': ok({ noticeId: 140, audience: 72, acknowledged: 18 }),
      'POST /rules/81/retire': ok(ruleRaw({ status: 'RETIRED' })),
      'POST /rules/81/new-version': ok(draftRaw({ id: 83, versionNo: 2 })),
    });
    wrap(<RuleEditorScreen ruleId={81} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Retire' }));
    await userEvent.type(screen.getByRole('textbox'), 'Replaced by the parking policy');
    await userEvent.click(screen.getByRole('button', { name: 'Retire rule' }));
    await waitFor(() =>
      expect(api.last('POST', '/rules/81/retire')?.body).toEqual({
        reason: 'Replaced by the parking policy',
      }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'New version' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/rules/83'));
  });

  it('edits and publishes a draft, and explains maker-checker', async () => {
    const api = mockApi({
      'GET /rules/82': ok(draftRaw()),
      'PATCH /rules/82': ok(draftRaw({ title: 'Parking in your own slot', version: 2 })),
      'POST /rules/82/publish': [
        err(409, 'MAKER_CHECKER_VIOLATION'),
        ok(draftRaw({ status: 'PUBLISHED', version: 3 })),
      ],
    });
    wrap(<RuleEditorScreen ruleId={82} />);
    const title = await screen.findByLabelText('Title');
    await userEvent.clear(title);
    await userEvent.type(title, 'Parking in your own slot');
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/rules/82')?.body).toMatchObject({
        version: 1,
        title: 'Parking in your own slot',
        defaultFinePaise: 50000,
      }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Publish' }));
    expect(await within(dialog).findByText('Someone else has to approve this.')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(api.calls.filter(c => c.path === '/rules/82/publish')).toHaveLength(2));
    expect(api.last('POST', '/rules/82/publish')?.body).toMatchObject({ version: 1 });
  });

  it('keeps the author from publishing and deletes a draft', async () => {
    setMe(sampleMe({ permissions: DOCUMENTS_ADMIN, features: DOCUMENTS_PREMIUM }, { id: 7 }));
    const api = mockApi({ 'GET /rules/82': ok(draftRaw()), 'DELETE /rules/82': { status: 204 } });
    wrap(<RuleEditorScreen ruleId={82} />);
    expect(await screen.findByRole('button', { name: 'Publish' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Delete draft' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete draft' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/rules'));
    expect(api.last('DELETE', '/rules/82')?.body).toEqual({ version: 1 });
  });

  it('is read-only for the auditor', async () => {
    signInAs(DOCUMENTS_AUDITOR, DOCUMENTS_PREMIUM);
    mockApi({ 'GET /rules/82': ok(draftRaw()) });
    wrap(<RuleEditorScreen ruleId={82} />);
    expect(await screen.findByTestId('rule-body')).toBeInTheDocument();
    expect(screen.queryByLabelText('Title')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete draft' })).toBeNull();
  });
});
