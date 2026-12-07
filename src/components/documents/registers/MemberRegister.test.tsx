import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { configureApiClient } from '@/lib/apiClient';
import { err, mockApi, navigationMock, ok, resetAll, router, search } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { flat } from '@/test/residentsFixtures';
import {
  DOCUMENTS_ADMIN,
  DOCUMENTS_AUDITOR,
  DOCUMENTS_PREMIUM,
  memberEntryRaw,
  pageOf,
  registerExportRaw,
} from '@/test/documentsFixtures';
import { STATUTORY_NOTE } from '../format';
import { admitBody, emptyAdmit } from './AdmitMemberDialog';
import { ceaseErrors } from './CeaseDialog';
import { importRows, parseCsv } from './ImportMembersDialog';
import { MemberRegisterScreen, memberQuery } from './MemberRegisterScreen';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => {
  resetAll();
  signInAs(DOCUMENTS_ADMIN, DOCUMENTS_PREMIUM);
});

const wrap = (ui: ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const joint = memberEntryRaw({
  id: 62,
  registerNo: 15,
  memberName: 'Priya Mehta',
  memberClass: 'JOINT',
  sharesHeld: 0,
  shareNoFrom: null,
  shareNoTo: null,
  amountPaidPaise: 0,
  shareCertificate: null,
  nomineeNames: [],
});
const list = (rows: unknown[] = [memberEntryRaw(), joint]) => ok(rows, 'OK', pageOf(rows.length));
const lastQuery = (api: { fn: { mock: { calls: unknown[][] } } }) =>
  new URL(String(api.fn.mock.calls.at(-1)![0])).searchParams;

describe('helpers', () => {
  it('builds the list query; an as-on date drops the status filter (BR-23-36)', () => {
    expect(memberQuery('ACTIVE', 'JOINT', ' Mehta ', '', 2)).toEqual({
      status: 'ACTIVE',
      memberClass: 'JOINT',
      asOn: undefined,
      q: 'Mehta',
      page: 2,
      limit: 25,
      sortBy: 'registerNo',
      sortOrder: 'asc',
    });
    expect(memberQuery('ACTIVE', '', '', '2025-03-31', 1)).toMatchObject({
      status: undefined,
      asOn: '2025-03-31',
    });
    expect(memberQuery('all', '', '', '', 1).status).toBeUndefined();
  });

  it('checks the admission form (BR-23-32) and drops shares for non-ordinary members', () => {
    const base = { ...emptyAdmit('2026-12-07'), unitId: 412, residentId: 88, admissionDate: '2026-12-01' };
    expect(admitBody({ ...base, unitId: null, residentId: null }, '2026-12-07').errors).toMatchObject({
      unitId: expect.any(String),
      residentId: expect.any(String),
    });
    expect(admitBody({ ...base, admissionDate: '2026-12-08' }, '2026-12-07').errors?.admissionDate).toMatch(
      /future/,
    );
    expect(admitBody({ ...base, entryDate: '2026-11-30' }, '2026-12-07').errors?.entryDate).toMatch(
      /before the admission/,
    );
    expect(
      admitBody({ ...base, sharesHeld: '4', shareNoFrom: '66', shareNoTo: '70' }, '2026-12-07').errors
        ?.sharesHeld,
    ).toBe('Numbers 66 to 70 make 5 shares.');
    expect(
      admitBody(
        { ...base, shareNoFrom: '66', shareNoTo: '70', amountPaid: '250', entranceFee: '100' },
        '2026-12-07',
      ).body,
    ).toEqual({
      unitId: 412,
      residentId: 88,
      memberClass: 'ORDINARY',
      admissionDate: '2026-12-01',
      entranceFeePaise: 10000,
      sharesHeld: 5,
      shareNoFrom: 66,
      shareNoTo: 70,
      amountPaidPaise: 25000,
    });
    const nominal = admitBody(
      { ...base, memberClass: 'NOMINAL', sharesHeld: '5', occupation: ' Teacher ' },
      '2026-12-07',
    ).body;
    expect(nominal).toEqual({
      unitId: 412,
      residentId: 88,
      memberClass: 'NOMINAL',
      admissionDate: '2026-12-01',
      occupation: 'Teacher',
    });
  });

  it('checks the cessation (BR-23-34)', () => {
    const f = { ceasedOn: '2027-01-10', cessationReason: '' as const, promoteEntryId: null, notes: '' };
    expect(ceaseErrors(f, { admissionDate: '2019-06-01' }, true, '2026-12-07')).toEqual({
      ceasedOn: 'Use a date at most 30 days ahead.',
      cessationReason: 'Choose the reason.',
      promoteEntryId: 'Choose who becomes the ordinary member.',
    });
    expect(
      ceaseErrors({ ...f, ceasedOn: '2019-05-31' }, { admissionDate: '2019-06-01' }, false, '2026-12-07')
        .ceasedOn,
    ).toMatch(/before the admission/);
  });

  it('reads import CSV (quotes, numbers, upper-case class, at most 200 rows)', () => {
    expect(parseCsv('a,"b, c",""""\r\n1,2,3\n\n')).toEqual([
      ['a', 'b, c', '"'],
      ['1', '2', '3'],
    ]);
    const r = importRows(
      'unitLabel,residentName,memberClass,admissionDate,registerNo,occupation\nA-1203,Rohan Mehta,ordinary,2019-06-01,14,\n',
    );
    expect(r).toEqual({
      error: null,
      rows: [
        {
          unitLabel: 'A-1203',
          residentName: 'Rohan Mehta',
          memberClass: 'ORDINARY',
          admissionDate: '2019-06-01',
          registerNo: 14,
        },
      ],
    });
    expect(importRows('unitLabel,residentName\nA,B').error).toMatch(/memberClass and admissionDate/);
    const many = ['memberClass,admissionDate', ...Array.from({ length: 201 }, () => 'JOINT,2020-01-01')];
    expect(importRows(many.join('\n')).error).toMatch(/at most 200/);
  });
});

describe('Registers › Members', () => {
  it('shows the register with the statutory note, filters and the as-on date', async () => {
    const api = mockApi({ 'GET /registers/members': list() });
    wrap(<MemberRegisterScreen />);
    const table = await screen.findByRole('table', { name: 'Register of members' });
    expect(screen.getByTestId('statutory-note')).toHaveTextContent(STATUTORY_NOTE);
    expect(within(table).getByRole('link', { name: 'Rohan Mehta' })).toHaveAttribute(
      'href',
      '/admin/registers/members/61',
    );
    expect(within(table).getByText('Anita Mehta')).toBeInTheDocument();
    expect(within(table).getByText(/Shares 66 to 70 · ₹250/)).toBeInTheDocument();
    expect(lastQuery(api).get('status')).toBe('ACTIVE');
    await userEvent.click(screen.getByRole('button', { name: 'Ceased' }));
    await waitFor(() => expect(lastQuery(api).get('status')).toBe('CEASED'));
    await userEvent.type(screen.getByLabelText('As on'), '2025-03-31');
    await waitFor(() => expect(lastQuery(api).get('asOn')).toBe('2025-03-31'));
    expect(lastQuery(api).get('status')).toBeNull();
    expect(screen.getByText(/Members on 31 Mar 2025/)).toBeInTheDocument();
  });

  it('shows empty and error states (with the request id)', async () => {
    mockApi({ 'GET /registers/members': [ok([], 'OK', pageOf(0)), err(500, 'INTERNAL')] });
    const a = wrap(<MemberRegisterScreen />);
    expect(await screen.findByText('No members in the register yet')).toBeInTheDocument();
    a.unmount();
    wrap(<MemberRegisterScreen />);
    expect(await screen.findByText(/req_test/)).toBeInTheDocument();
  });

  it('auditor: export only, no admit, import or cease', async () => {
    signInAs(DOCUMENTS_AUDITOR, DOCUMENTS_PREMIUM);
    mockApi({ 'GET /registers/members': list() });
    wrap(<MemberRegisterScreen />);
    await screen.findByRole('table', { name: 'Register of members' });
    expect(screen.getByRole('button', { name: 'Export' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Admit member' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Import' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cease Rohan Mehta' })).toBeNull();
  });

  it('ceases the ordinary member with a joint member promoted, after step-up', async () => {
    const stepUp = vi.fn(async () => true);
    configureApiClient({ stepUp });
    const api = mockApi({
      'GET /registers/members': list(),
      'POST /registers/members/61/cease': [
        err(401, 'REAUTH_REQUIRED'),
        ok({
          ceased: memberEntryRaw({ status: 'CEASED', ceasedOn: '2026-12-07', cessationReason: 'SOLD' }),
          promoted: { ...joint, memberClass: 'ORDINARY' },
        }),
      ],
    });
    wrap(<MemberRegisterScreen />);
    await userEvent.click(await screen.findByRole('button', { name: 'Cease Rohan Mehta' }));
    const modal = await screen.findByRole('dialog', { name: 'Cease Rohan Mehta' });
    const promote = await within(modal).findByLabelText(/New ordinary member/);
    await userEvent.click(within(modal).getByRole('button', { name: 'Cease membership' }));
    expect(within(modal).getByText('Choose who becomes the ordinary member.')).toBeInTheDocument();
    await userEvent.selectOptions(within(modal).getByLabelText(/Reason/), 'SOLD');
    await userEvent.selectOptions(promote, '62');
    await userEvent.click(within(modal).getByRole('button', { name: 'Cease membership' }));
    await waitFor(() =>
      expect(api.last('POST', '/registers/members/61/cease')?.body).toEqual({
        version: 2,
        ceasedOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        cessationReason: 'SOLD',
        promoteEntryId: 62,
      }),
    );
    expect(stepUp).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Priya Mehta is now the ordinary member/)).toBeInTheDocument();
    const q = new URL(String(api.fn.mock.calls.find(c => String(c[0]).includes('memberClass=JOINT'))![0]))
      .searchParams;
    expect(q.get('unitId')).toBe('412');
  });

  it('admits a member: flat, resident with the right link, class', async () => {
    const api = mockApi({
      'GET /registers/members': list(),
      'GET /residents/units': ok([flat({ unitId: 412, unitLabel: 'A-1203' })], 'OK', pageOf(1)),
      'GET /residents': ok(
        [
          {
            id: 88,
            name: 'Rohan Mehta',
            links: [{ unitId: 412, relation: 'OWNER', toDate: null }],
          },
          { id: 90, name: 'Karan Rao', links: [{ unitId: 412, relation: 'TENANT', toDate: null }] },
        ],
        'OK',
        pageOf(2),
      ),
      'POST /registers/members': {
        status: 201,
        data: { ...memberEntryRaw({ id: 63, registerNo: 16, memberName: 'Karan Rao' }), nominationSets: [] },
      },
    });
    wrap(<MemberRegisterScreen />);
    await userEvent.click(await screen.findByRole('button', { name: 'Admit member' }));
    const modal = await screen.findByRole('dialog', { name: 'Admit a member' });
    await userEvent.type(within(modal).getByLabelText('Search flat'), 'A-12');
    await within(modal).findByRole('option', { name: 'A-1203' });
    await userEvent.selectOptions(within(modal).getByLabelText(/^Flat/), '412');
    await userEvent.selectOptions(within(modal).getByLabelText(/Member class/), 'NOMINAL');
    const resident = within(modal).getByLabelText(/^Resident/);
    await within(modal).findByRole('option', { name: 'Karan Rao' });
    expect(within(modal).queryByRole('option', { name: 'Rohan Mehta' })).toBeNull();
    await userEvent.selectOptions(resident, '90');
    await userEvent.click(within(modal).getByRole('button', { name: 'Admit' }));
    await waitFor(() =>
      expect(api.last('POST', '/registers/members')?.body).toMatchObject({
        unitId: 412,
        residentId: 90,
        memberClass: 'NOMINAL',
      }),
    );
    expect(await screen.findByText('Karan Rao admitted as member no. 16.')).toBeInTheDocument();
  });

  it('imports with a dry run first, then all rows', async () => {
    const api = mockApi({
      'GET /registers/members': list(),
      'POST /registers/members/import': (body: unknown) =>
        (body as { dryRun: boolean }).dryRun
          ? (body as { rows: unknown[] }).rows.length === 2
            ? ok({
                valid: 1,
                invalid: 1,
                errors: [{ row: 2, field: 'residentName', code: 'NOT_FOUND', message: 'No such resident' }],
              })
            : ok({ valid: 1, invalid: 0, errors: [] })
          : { status: 201, data: { imported: 1, entryIds: [64] } },
    });
    wrap(<MemberRegisterScreen />);
    await userEvent.click(await screen.findByRole('button', { name: 'Import' }));
    const modal = await screen.findByRole('dialog', { name: 'Import members' });
    const box = within(modal).getByLabelText('Rows');
    await userEvent.click(box);
    await userEvent.paste(
      'unitLabel,residentName,memberClass,admissionDate\nA-1203,Rohan Mehta,ORDINARY,2019-06-01\nA-1204,Nobody,JOINT,2019-06-01',
    );
    expect(within(modal).getByRole('button', { name: 'Import' })).toBeDisabled();
    await userEvent.click(within(modal).getByRole('button', { name: 'Check rows' }));
    expect(await within(modal).findByText('1 valid, 1 with errors.')).toBeInTheDocument();
    expect(within(modal).getByText('No such resident')).toBeInTheDocument();
    expect(within(modal).getByRole('button', { name: 'Import' })).toBeDisabled();
    await userEvent.clear(box);
    await userEvent.paste(
      'memberClass,admissionDate,unitLabel,residentName\nORDINARY,2019-06-01,A-1203,Rohan',
    );
    await userEvent.click(within(modal).getByRole('button', { name: 'Check rows' }));
    await userEvent.click(await within(modal).findByRole('button', { name: 'Import 1 row' }));
    await waitFor(() =>
      expect(api.last('POST', '/registers/members/import')?.body).toEqual({
        dryRun: false,
        rows: [
          {
            memberClass: 'ORDINARY',
            admissionDate: '2019-06-01',
            unitLabel: 'A-1203',
            residentName: 'Rohan',
          },
        ],
      }),
    );
    expect(await screen.findByText('1 member imported.')).toBeInTheDocument();
  });

  it('starts an export, shows its status from ?export= and the download once ready', async () => {
    const api = mockApi({
      'GET /registers/members': list(),
      'POST /registers/exports': { status: 202, data: { id: 45, status: 'QUEUED' } },
      'GET /registers/exports/45': ok(registerExportRaw({ id: 45, register: 'SHARES', format: 'CSV' })),
    });
    wrap(<MemberRegisterScreen />);
    await userEvent.click(await screen.findByRole('button', { name: 'Export' }));
    const modal = await screen.findByRole('dialog', { name: 'Export a register' });
    await userEvent.selectOptions(within(modal).getByLabelText('Register'), 'SHARES');
    // CSV first (guide): the default format.
    expect(within(modal).getByLabelText('Format')).toHaveValue('CSV');
    expect(within(modal).getByText('You will be asked to confirm it is you.')).toBeInTheDocument();
    await userEvent.click(within(modal).getByRole('button', { name: 'Export' }));
    await waitFor(() =>
      expect(api.last('POST', '/registers/exports')?.body).toEqual({ register: 'SHARES', format: 'CSV' }),
    );
    expect(router.replace).toHaveBeenLastCalledWith('/admin/registers/members?export=45');
    const status = await screen.findByTestId('export-status');
    expect(await within(status).findByText('Queued')).toBeInTheDocument();
    expect(within(status).getByText(/Share register · CSV/)).toBeInTheDocument();
  });

  it('opens ?export=44 (deep link of registers.export_ready): ready with a download, failed with a hint', async () => {
    search.current = new URLSearchParams('export=44');
    mockApi({
      'GET /registers/members': list(),
      'GET /registers/exports/44': ok(
        registerExportRaw({ status: 'READY', url: 'https://files.example/reg.xlsx', completedAt: 'x' }),
      ),
    });
    const a = wrap(<MemberRegisterScreen />);
    const status = await screen.findByTestId('export-status');
    expect(await within(status).findByRole('link', { name: 'Download' })).toHaveAttribute(
      'href',
      'https://files.example/reg.xlsx',
    );
    await userEvent.click(within(status).getByRole('button', { name: 'Close' }));
    expect(router.replace).toHaveBeenLastCalledWith('/admin/registers/members');
    expect(screen.queryByTestId('export-status')).toBeNull();
    a.unmount();
    mockApi({
      'GET /registers/members': list(),
      'GET /registers/exports/44': ok(registerExportRaw({ status: 'FAILED', errorCode: 'RENDER_FAILED' })),
    });
    wrap(<MemberRegisterScreen />);
    expect(await screen.findByText(/The export failed \(RENDER_FAILED\)/)).toBeInTheDocument();
  });

  it('says why an export is refused (rate limit)', async () => {
    mockApi({
      'GET /registers/members': list(),
      'POST /registers/exports': err(429, 'RATE_LIMITED'),
    });
    wrap(<MemberRegisterScreen />);
    await userEvent.click(await screen.findByRole('button', { name: 'Export' }));
    const modal = await screen.findByRole('dialog', { name: 'Export a register' });
    await userEvent.click(within(modal).getByRole('button', { name: 'Export' }));
    expect(await within(modal).findByText('Too many tries. Wait a while and try again.')).toBeInTheDocument();
  });
});
