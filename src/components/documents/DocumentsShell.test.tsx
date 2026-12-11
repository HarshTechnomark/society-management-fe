import { render, renderHook, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, navigationMock, ok, resetAll, router, sampleMe, type Reply } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  DOCUMENTS_ADMIN,
  DOCUMENTS_AUDITOR,
  DOCUMENTS_FAMILY,
  DOCUMENTS_PREMIUM,
  DOCUMENTS_RESIDENT,
  DOCUMENTS_STARTER,
  DOCUMENTS_TREASURER,
  certificateDetailRaw,
  certificateRequestRaw,
  complianceItemDetailRaw,
  complianceSummaryRaw,
  documentRaw,
  folderTreeRaw,
  memberDetailRaw,
  memberEntryRaw,
  myMembershipRaw,
  myRuleBookRaw,
  myViolationRaw,
  nominationSetRaw,
  occurrenceRaw,
  pageOf,
  residentCertificateTypeRaw,
  residentDocumentRaw,
  ruleRaw,
  ruleSummaryRaw,
  shareCertificateRaw,
  shareDetailRaw,
  storageRaw,
  verifyRaw,
  violationRaw,
} from '@/test/documentsFixtures';
import { ADMIN_NAV, activeHref, visibleAdminNav } from '@/components/setup/AdminNav';
import { RESIDENT_DESTINATIONS as RESIDENT_NAV } from '@/components/resident/destinations';
import { adminLink, residentLink } from '@/components/notifications/format';
import { ApiError } from '@/lib/apiClient';
import {
  documentsError,
  escalatedFine,
  expiryText,
  fieldLabel,
  fileSize,
  isFinancialYear,
  isMinorOn,
  needsFinancialYear,
  needsValidity,
  nomineeTotal,
  normaliseTags,
  plainDocumentsError,
  reasonText,
  routeId,
  shareRange,
  storageTone,
} from './format';
import { DocumentsIndex } from './DocumentsIndex';
import { DocumentsPlanGate } from './DocumentsPlanGate';
import { DocumentsPlaceholder } from './DocumentsPlaceholder';
import { useDocumentsCaps } from './hooks';

vi.mock('next/navigation', () => ({
  ...navigationMock(),
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

import LibraryPage from '@/app/(admin)/admin/documents/library/page';
import PacksPage from '@/app/(admin)/admin/documents/packs/page';
import CompliancePage from '@/app/(admin)/admin/compliance/page';
import ComplianceItemPage from '@/app/(admin)/admin/compliance/items/[itemId]/page';
import CertificatesPage from '@/app/(admin)/admin/certificates/page';
import CertificateSettingsPage from '@/app/(admin)/admin/settings/certificates/page';
import RegistersIndex from '@/app/(admin)/admin/registers/page';
import MembersPage from '@/app/(admin)/admin/registers/members/page';
import MemberEntryPage from '@/app/(admin)/admin/registers/members/[entryId]/page';
import SharesPage from '@/app/(admin)/admin/registers/share-certificates/page';
import SharePage from '@/app/(admin)/admin/registers/share-certificates/[certificateId]/page';
import NominationsPage from '@/app/(admin)/admin/registers/nominations/page';
import RulesPage from '@/app/(admin)/admin/rules/page';
import NewRulePage from '@/app/(admin)/admin/rules/new/page';
import RulePage from '@/app/(admin)/admin/rules/[ruleId]/page';
import ViolationsPage from '@/app/(admin)/admin/rules/violations/page';
import ViolationPage from '@/app/(admin)/admin/rules/violations/[violationId]/page';
import DocumentsSettingsPage from '@/app/(admin)/admin/settings/documents/page';
import SocietyDocumentsPage from '@/app/(resident)/resident/community/documents/page';
import MyCertificatesPage from '@/app/(resident)/resident/community/certificates/page';
import NewCertificatePage from '@/app/(resident)/resident/community/certificates/new/page';
import MyCertificatePage from '@/app/(resident)/resident/community/certificates/[requestId]/page';
import MembershipPage from '@/app/(resident)/resident/profile/membership/page';
import RuleBookPage from '@/app/(resident)/resident/community/rules/page';
import MyViolationsPage from '@/app/(resident)/resident/community/violations/page';
import MyViolationPage from '@/app/(resident)/resident/community/violations/[violationId]/page';
import VerifyPage from '@/app/(public)/verify/[code]/page';

beforeEach(() => resetAll());

type Gate = ReactElement<{
  title: string;
  view: string | string[];
  feature: string | string[];
  children: ReactElement;
}>;
const params = <K extends string>(k: K, v: string) => ({
  params: Promise.resolve({ [k]: v } as Record<K, string>),
});

describe('plan gate and index', () => {
  it('gates by permission, then plan (any of two keys), and lets read-mode in', async () => {
    signInAs(DOCUMENTS_RESIDENT, DOCUMENTS_PREMIUM);
    const a = render(
      <DocumentsPlanGate>
        <p>inside</p>
      </DocumentsPlanGate>,
    );
    expect(await screen.findByText('You do not have access')).toBeInTheDocument();
    a.unmount();
    signInAs(DOCUMENTS_ADMIN, DOCUMENTS_STARTER);
    const b = render(
      <DocumentsPlanGate
        title="Compliance calendar"
        view="documents.compliance.view"
        feature="documents.compliance_calendar"
      >
        <p>inside</p>
      </DocumentsPlanGate>,
    );
    expect(
      await screen.findByText(/Compliance calendar is not (part of|available in) your/),
    ).toBeInTheDocument();
    b.unmount();
    signInAs(DOCUMENTS_ADMIN, ['documents.audit_compliance_pack']);
    const c = render(
      <DocumentsPlanGate
        title="Packs"
        view="documents.documents.edit"
        feature={['documents.handover_pack', 'documents.audit_compliance_pack']}
      >
        <p>inside</p>
      </DocumentsPlanGate>,
    );
    expect(await screen.findByText('inside')).toBeInTheDocument();
    c.unmount();
    signInAs(['documents.rules.view'], DOCUMENTS_STARTER);
    render(
      <DocumentsPlanGate title="Settings" view={['documents.documents.view', 'documents.rules.view']}>
        <p>inside</p>
      </DocumentsPlanGate>,
    );
    expect(await screen.findByText('inside')).toBeInTheDocument();
  });

  it('opens the first area the member may see', async () => {
    signInAs(['documents.certificates.view'], DOCUMENTS_STARTER);
    render(<DocumentsIndex />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/admin/certificates'));
  });

  it('says so when no area is open, and shows the plan prompt without the plan', async () => {
    signInAs(['documents.compliance.view'], DOCUMENTS_STARTER);
    const a = render(<DocumentsIndex />);
    expect(await screen.findByText('Nothing to show')).toBeInTheDocument();
    a.unmount();
    signInAs(DOCUMENTS_ADMIN, []);
    render(<DocumentsIndex />);
    expect(await screen.findByText(/Documents is not (part of|available in) your/)).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('keeps the stand-in with its owner part', () => {
    render(<DocumentsPlaceholder title="Library" spec="11.1" part="A" />);
    const el = screen.getByTestId('documents-placeholder');
    expect(el).toHaveTextContent('Library');
    expect(el).toHaveAttribute('data-part', 'A');
  });
});

/** Part A screens (library, packs, compliance, resident documents) load these on mount. */
const PART_A_API = {
  'GET /document-folders': ok(folderTreeRaw()),
  'GET /documents': ok([documentRaw()], 'OK', pageOf(1)),
  'GET /documents/storage': ok(storageRaw()),
  'GET /compliance/summary': ok(complianceSummaryRaw()),
  'GET /compliance/occurrences': ok([occurrenceRaw()], 'OK', pageOf(1)),
  'GET /compliance/items/201': ok(complianceItemDetailRaw()),
  'GET /me/society-documents': ok([residentDocumentRaw()], 'OK', pageOf(1)),
};

/** Part C screens (registers) load these on mount. */
const PART_C_API = {
  'GET /registers/members': ok([memberEntryRaw()], 'OK', pageOf(1)),
  'GET /registers/members/61': ok(memberDetailRaw()),
  'GET /registers/members/61/nominations': ok([nominationSetRaw()]),
  'GET /share-certificates': ok([shareCertificateRaw()], 'OK', pageOf(1)),
  'GET /share-certificates/71': ok(shareDetailRaw()),
  'GET /me/membership': ok(myMembershipRaw()),
};

/** Part D screens (rule book, violations, settings, resident rules) load these on mount. */
const PART_D_API = {
  'GET /rules': ok([ruleSummaryRaw()], 'OK', pageOf(1)),
  'GET /rules/81': ok(ruleRaw()),
  'GET /rules/81/ack-summary': ok({ noticeId: 140, audience: 72, acknowledged: 18 }),
  'GET /rule-violations': ok([violationRaw()], 'OK', pageOf(1)),
  'GET /rule-violations/901': ok(violationRaw()),
  'GET /society/settings': ok([]),
  'GET /me/rule-book': ok(myRuleBookRaw()),
  'GET /me/violations': ok([myViolationRaw()], 'OK', pageOf(1)),
  'GET /me/violations/901': ok(myViolationRaw()),
};

describe('route pages', () => {
  // Parts A, C and D: `<part>:<page heading>` of the built screen (part B has its own table below).
  const cases: [string, () => Gate | Promise<Gate>, string, string | string[], string | readonly string[]][] =
    [
      [
        'library',
        () => LibraryPage(),
        'A:Library',
        'documents.documents.view',
        'documents.folder_repository',
      ],
      [
        'packs',
        () => PacksPage(),
        'A:Handover and audit packs',
        'documents.documents.edit',
        ['documents.handover_pack', 'documents.audit_compliance_pack'],
      ],
      [
        'compliance',
        () => CompliancePage(),
        'A:Compliance calendar',
        'documents.compliance.view',
        'documents.compliance_calendar',
      ],
      [
        'compliance item',
        () => ComplianceItemPage(params('itemId', '201')),
        'A:Fire NOC renewal',
        'documents.compliance.view',
        'documents.compliance_calendar',
      ],
      [
        'members',
        () => MembersPage(),
        'C:Register of members',
        'documents.registers.view',
        'documents.statutory_registers',
      ],
      [
        'member entry',
        () => MemberEntryPage(params('entryId', '61')),
        'C:Rohan Mehta',
        'documents.registers.view',
        'documents.statutory_registers',
      ],
      [
        'shares',
        () => SharesPage(),
        'C:Share certificates',
        'documents.registers.view',
        'documents.statutory_registers',
      ],
      [
        'share',
        () => SharePage(params('certificateId', '71')),
        'C:SHR/000014',
        'documents.registers.view',
        'documents.statutory_registers',
      ],
      [
        'nominations',
        () => NominationsPage(),
        'C:Nominations',
        'documents.registers.view',
        'documents.statutory_registers',
      ],
      ['rules', () => RulesPage(), 'D:Rule book', 'documents.rules.view', 'documents.rule_book_and_fines'],
      [
        'new rule',
        () => NewRulePage(),
        'D:New rule',
        'documents.rules.view',
        'documents.rule_book_and_fines',
      ],
      [
        'rule',
        () => RulePage(params('ruleId', '81')),
        'D:Parking in allotted slots only',
        'documents.rules.view',
        'documents.rule_book_and_fines',
      ],
      [
        'violations',
        () => ViolationsPage(),
        'D:Violations',
        'documents.rules.view',
        'documents.rule_book_and_fines',
      ],
      [
        'violation',
        () => ViolationPage(params('violationId', '901')),
        'D:A-1203 · Parking in allotted slots only',
        'documents.rules.view',
        'documents.rule_book_and_fines',
      ],
      [
        'documents settings',
        () => DocumentsSettingsPage(),
        'D:Documents settings',
        ['documents.documents.view', 'documents.rules.view', 'documents.compliance.view'],
        ['documents.folder_repository', 'documents.rule_book_and_fines'],
      ],
      [
        'society documents',
        () => SocietyDocumentsPage(),
        'A:Society documents',
        'resident.documents.view',
        'documents.folder_repository',
      ],
      [
        'membership',
        () => MembershipPage(),
        'C:My membership',
        'resident.documents.view',
        'documents.statutory_registers',
      ],
      [
        'rule book',
        () => RuleBookPage(),
        'D:Rules',
        'resident.documents.view',
        'documents.rule_book_and_fines',
      ],
      [
        'my violations',
        () => MyViolationsPage(),
        'D:My violations',
        'resident.documents.view',
        'documents.rule_book_and_fines',
      ],
      [
        'my violation',
        () => MyViolationPage(params('violationId', '901')),
        'D:Parking in allotted slots only',
        'resident.documents.view',
        'documents.rule_book_and_fines',
      ],
    ];

  it.each(cases)('%s: gate keys, then the screen of part %s', async (_name, page, part, view, feature) => {
    const el = await page();
    expect(el.props.view).toEqual(view);
    expect(el.props.feature).toEqual(feature);
    signInAs(DOCUMENTS_ADMIN.concat(DOCUMENTS_RESIDENT), DOCUMENTS_PREMIUM);
    const heading = part.slice(part.indexOf(':') + 1);
    mockApi({ ...PART_A_API, ...PART_C_API, ...PART_D_API });
    render(el);
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
    expect(screen.queryByTestId('documents-placeholder')).toBeNull();
  });

  it('passes ids to the screens and refuses bad ones', async () => {
    const e = await MemberEntryPage(params('entryId', '61'));
    expect(e.props.children.props).toEqual({ entryId: 61 });
    expect((await RulePage(params('ruleId', '81'))).props.children.props).toEqual({ ruleId: 81 });
    expect((await NewRulePage()).props.children.props).toEqual({});
    await expect(MemberEntryPage(params('entryId', '0'))).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(ViolationPage(params('violationId', 'abc'))).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(MyCertificatePage(params('requestId', '012'))).rejects.toThrow('NEXT_NOT_FOUND');
    expect(() => RegistersIndex()).toThrow('NEXT_REDIRECT /admin/registers/members');
    expect(routeId('12')).toBe(12);
    expect(routeId('-1')).toBeNull();
  });

  it('opens the public verification page without a gate', async () => {
    const el = (await VerifyPage(params('code', 'AB12CD34EF56GH78'))) as ReactElement<{ code: string }>;
    expect(el.props.code).toBe('AB12CD34EF56GH78');
    // Part B replaced the placeholder: the public card, no session needed.
    mockApi({ 'GET /public/certificates/AB12CD34EF56GH78/verify': ok(verifyRaw()) });
    render(el);
    expect(await screen.findByTestId('verify-status')).toHaveTextContent('Valid');
    expect(screen.queryByTestId('documents-placeholder')).toBeNull();
  });

  // Part B screens (certificates): gate keys, then the real screen instead of the placeholder.
  const partB: [string, () => Gate | Promise<Gate>, string, string, Record<string, Reply>][] = [
    [
      'certificates',
      () => CertificatesPage(),
      'documents.certificates.view',
      'Certificates',
      { 'GET /certificate-requests': ok([certificateRequestRaw()], 'OK', pageOf(1)) },
    ],
    [
      'certificate settings',
      () => CertificateSettingsPage(),
      'documents.certificates.view',
      'Certificate settings',
      { 'GET /society/settings': ok([]) },
    ],
    [
      'my certificates',
      () => MyCertificatesPage(),
      'resident.documents.view',
      'Certificates',
      { 'GET /me/certificate-requests': ok([], 'OK', pageOf(0)) },
    ],
    [
      'new certificate',
      () => NewCertificatePage(),
      'resident.documents.create',
      'New certificate',
      { 'GET /me/certificate-types': ok([residentCertificateTypeRaw()]) },
    ],
    [
      'my certificate',
      () => MyCertificatePage(params('requestId', '530')),
      'resident.documents.view',
      'No Dues Certificate',
      { 'GET /me/certificate-requests/530': ok(certificateDetailRaw()) },
    ],
  ];
  it.each(partB)('%s: gate keys, then the part B screen', async (_name, page, view, heading, routes) => {
    const el = await page();
    expect(el.props.view).toEqual(view);
    expect(el.props.feature).toEqual('documents.certificate_desk');
    signInAs(DOCUMENTS_ADMIN.concat(DOCUMENTS_RESIDENT), DOCUMENTS_PREMIUM);
    mockApi(routes);
    render(el);
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
    expect(screen.queryByTestId('documents-placeholder')).toBeNull();
  });
});

describe('capabilities', () => {
  it('gives the chairman everything on Premium', () => {
    signInAs(DOCUMENTS_ADMIN, DOCUMENTS_PREMIUM);
    const c = renderHook(() => useDocumentsCaps()).result.current;
    expect(c.inPlan).toBe(true);
    expect(c.library).toMatchObject({ read: true, upload: true, hold: true, expiry: true, storage: true });
    expect(c.packs).toMatchObject({ handover: true, audit: true });
    expect(c.certificates).toMatchObject({
      create: true,
      bulk: true,
      approve: true,
      settings: { edit: true },
    });
    expect(c.registers).toMatchObject({ edit: true, export: true, sharePdf: true });
    expect(c.rules.approve).toBe(true);
    expect(c.compliance).toMatchObject({ create: true, edit: true, healthScore: true });
    expect(c.me.documents).toBe(false);
  });

  it('keeps Starter societies out of Standard and Premium parts', () => {
    signInAs(DOCUMENTS_ADMIN, DOCUMENTS_STARTER);
    const c = renderHook(() => useDocumentsCaps()).result.current;
    expect(c.library).toMatchObject({ read: true, expiry: false, editValidity: false });
    expect(c.packs.read).toBe(false);
    expect(c.compliance.read).toBe(false);
    expect(c.certificates).toMatchObject({ read: true, bulk: false });
    expect(c.registers).toMatchObject({ read: true, sharePdf: false });
  });

  it('follows the default matrix for the auditor, the treasurer and residents', () => {
    signInAs(DOCUMENTS_AUDITOR, DOCUMENTS_PREMIUM);
    const a = renderHook(() => useDocumentsCaps()).result.current;
    expect(a.registers).toMatchObject({ read: true, edit: false, export: true });
    expect(a.library).toMatchObject({ read: true, upload: false, delete: false });
    expect(a.rules.approve).toBe(false);
    signInAs(DOCUMENTS_TREASURER, DOCUMENTS_PREMIUM);
    const t = renderHook(() => useDocumentsCaps()).result.current;
    expect(t.certificates).toMatchObject({ read: true, create: false, approve: true });
    expect(t.library.upload).toBe(true);
    signInAs(DOCUMENTS_RESIDENT, DOCUMENTS_PREMIUM);
    const r = renderHook(() => useDocumentsCaps()).result.current;
    expect(r.me).toMatchObject({
      documents: true,
      requestCertificate: true,
      membership: true,
      bylaws: true,
      act: true,
    });
    expect(r.library.read).toBe(false);
    signInAs(DOCUMENTS_FAMILY, DOCUMENTS_PREMIUM);
    const f = renderHook(() => useDocumentsCaps()).result.current;
    expect(f.me).toMatchObject({ violations: true, requestCertificate: false, act: false });
  });
});

describe('nav entries and deep links', () => {
  const hrefs = (perms: string[], features: string[]) => {
    signInAs(perms, features);
    return visibleAdminNav(sampleMe({ permissions: perms, features })).flatMap(g => g.items.map(i => i.href));
  };
  it('lists the Documents and compliance group with each area behind its key and plan', () => {
    const group = ADMIN_NAV.find(g => g.title === 'Documents and compliance');
    expect(group?.items.map(i => i.label)).toEqual([
      'Library',
      'Packs',
      'Certificates',
      'Register of members',
      'Share certificates',
      'Nominations',
      'Rule book',
      'Violations',
      'Compliance calendar',
      'Certificate settings',
      'Documents settings',
    ]);
    const all = hrefs(DOCUMENTS_ADMIN, DOCUMENTS_PREMIUM);
    expect(all).toEqual(expect.arrayContaining(group!.items.map(i => i.href)));
    const starter = hrefs(DOCUMENTS_ADMIN, DOCUMENTS_STARTER);
    expect(starter).toContain('/admin/registers/members');
    expect(starter).not.toContain('/admin/compliance');
    expect(starter).not.toContain('/admin/documents/packs');
    expect(hrefs(DOCUMENTS_AUDITOR, DOCUMENTS_PREMIUM)).not.toContain('/admin/documents/packs');
    expect(hrefs(['documents.rules.view'], DOCUMENTS_STARTER)).toContain('/admin/settings/documents');
    expect(activeHref('/admin/rules/violations/901')).toBe('/admin/rules/violations');
    expect(activeHref('/admin/rules/81')).toBe('/admin/rules');
    expect(activeHref('/admin/registers/members/61')).toBe('/admin/registers/members');
  });

  it('has the resident entries behind `resident.documents.view` and their plan keys', () => {
    const byHref = (h: string) => RESIDENT_NAV.find(i => i.href === h);
    expect(byHref('/resident/community/documents')).toMatchObject({
      keys: ['resident.documents.view'],
      feature: 'documents.folder_repository',
    });
    expect(byHref('/resident/community/certificates')?.feature).toBe('documents.certificate_desk');
    expect(byHref('/resident/profile/membership')?.feature).toBe('documents.statutory_registers');
    expect(byHref('/resident/community/rules')?.feature).toBe('documents.rule_book_and_fines');
    expect(byHref('/resident/community/violations')?.feature).toBe('documents.rule_book_and_fines');
    // module 09 personal documents keep their page
    expect(byHref('/resident/profile/documents')?.label).toBe('My documents');
  });

  it('maps the module 23 notification deep links (BE README 3.7)', () => {
    expect(adminLink('/documents/certificates/530')).toBe('/admin/certificates?open=530');
    expect(adminLink('/documents/library?documentId=412')).toBe('/admin/documents/library?documentId=412');
    expect(adminLink('/documents/library?tab=storage')).toBe('/admin/documents/library?tab=storage');
    expect(adminLink('/documents/packs/31')).toBe('/admin/documents/packs?open=31');
    expect(adminLink('/registers/exports/44')).toBe('/admin/registers/members?export=44');
    expect(adminLink('/registers/share-certificates/71')).toBe('/admin/registers/share-certificates/71');
    expect(adminLink('/registers/members/61')).toBe('/admin/registers/members/61');
    expect(adminLink('/rules/violations/901')).toBe('/admin/rules/violations/901');
    expect(adminLink('/compliance/occurrences/3001')).toBe('/admin/compliance?open=3001');
    expect(residentLink('/me/certificates/530')).toBe('/resident/community/certificates/530');
    expect(residentLink('/me/membership')).toBe('/resident/profile/membership');
    expect(residentLink('/me/rule-book')).toBe('/resident/community/rules');
    expect(residentLink('/me/violations/901')).toBe('/resident/community/violations/901');
    expect(residentLink('/me/violations')).toBe('/resident/community/violations');
    expect(residentLink('/me/society-documents')).toBe('/resident/community/documents');
    // earlier modules keep their links
    expect(adminLink('/parking/violations/12')).toBe('/admin/parking?tab=violations');
    expect(residentLink('/me/polls/55')).toBe('/resident/community/polls/55');
  });
});

describe('format helpers', () => {
  it('previews the library rules', () => {
    expect(needsFinancialYear('AUDIT_REPORT')).toBe(true);
    expect(needsFinancialYear('INSURANCE')).toBe(false);
    expect(needsValidity('INSURANCE', true)).toBe(true);
    expect(needsValidity('INSURANCE', false)).toBe(false);
    expect(isFinancialYear('2026-27')).toBe(true);
    expect(isFinancialYear('2099-00')).toBe(true);
    expect(isFinancialYear('2026-28')).toBe(false);
    expect(normaliseTags([' Fire ', 'fire', 'bad!', 'AMC 2026'])).toEqual(['fire', 'amc 2026']);
    expect(fileSize(1_572_864)).toBe('1.5 MB');
    expect(fileSize(500)).toBe('500 B');
    expect(storageTone(80, 80)).toBe('warn');
    expect(storageTone(100, 80)).toBe('bad');
    expect(storageTone(null, 80)).toBe('info');
    expect(expiryText(12)).toBe('Expires in 12 days');
    expect(expiryText(0)).toBe('Expires today');
    expect(expiryText(-1)).toBe('Expired 1 day ago');
  });

  it('previews nominations, shares and fines', () => {
    expect(nomineeTotal(['33.33', '33.33', '33.34'])).toEqual({ total: '100.00', ok: true });
    expect(nomineeTotal([50, 49.99])).toEqual({ total: '99.99', ok: false });
    expect(isMinorOn('2010-12-08', '2028-12-07')).toBe(true);
    expect(isMinorOn('2010-12-07', '2028-12-07')).toBe(false);
    expect(isMinorOn(null, '2028-12-07')).toBe(false);
    expect(shareRange(66, 70)).toBe('Shares 66 to 70');
    expect(shareRange(66, 66)).toBe('Share 66');
    const steps = [
      { offenceNo: 2, multiplierPercent: 150 },
      { offenceNo: 3, multiplierPercent: 200 },
    ];
    expect(escalatedFine(50000, steps, 1, 200000)).toBe(50000);
    expect(escalatedFine(50000, steps, 2, 200000)).toBe(75000);
    expect(escalatedFine(50000, steps, 5, 80000)).toBe(80000);
  });

  it('reads error texts, field names and certificate reasons', () => {
    expect(documentsError(new ApiError(409, 'LEGAL_HOLD_ACTIVE', 'x'))).toMatch(/legal hold/);
    expect(
      documentsError(
        new ApiError(422, 'CERTIFICATE_BLOCKED_DUES', 'x', [
          { field: 'unitId', message: 'dues', balancePaise: 245000 } as never,
        ]),
      ),
    ).toMatch(/Due now: ₹2,450/);
    expect(
      documentsError(
        new ApiError(400, 'VALIDATION_FAILED', 'x', [
          { field: 'nominees.1.sharePercent', message: 'too high' },
        ]),
      ),
    ).toBe('Nominee 2, share percent: too high.');
    expect(fieldLabel('validUntil')).toBe('Valid until');
    expect(fieldLabel('loanAmountPaise')).toBe('Loan amount');
    expect(documentsError(new ApiError(418, 'SOMETHING_NEW', 'Server text'))).toBe('Server text');
    const plain = plainDocumentsError(
      new ApiError(409, 'FOLDER_NOT_EMPTY', 'x', undefined, 'req_9'),
    ) as ApiError;
    expect(plain.requestId).toBe('req_9');
    expect(plain.message).toMatch(/Move or archive/);
    expect(reasonText('CERTIFICATE_REQUEST_OPEN')).toMatch(/already open/);
    expect(reasonText('NO_BILL_TO')).toMatch(/bill-to/);
    expect(reasonText(null)).toBe('');
  });
});
