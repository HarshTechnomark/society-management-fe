import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { mapVendorDetail } from '@/services/vendorsMappers';
import { err, mockApi, navigationMock, ok, resetAll, router } from '@/test/helpers';
import { fakeUploader, signInAs } from '@/test/residentsHelpers';
import {
  VENDORS_ADMIN,
  VENDORS_PREMIUM,
  pageOf,
  vendorDetailRaw,
  vendorRaw,
  vendorSavedRaw,
} from '@/test/vendorsFixtures';
import { VendorsTab, vendorListQuery } from './VendorsTab';
import {
  emptyVendorForm,
  gstinHint,
  vendorBody,
  vendorFormErrors,
  vendorFormOf,
  vendorPatch,
  type VendorForm,
} from './vendorForm';

vi.mock('next/navigation', () => navigationMock());
// Long user-event flows; the default 5 s is too short when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => resetAll());

type Routes = Parameters<typeof mockApi>[0];
const aqua = vendorRaw({
  id: 32,
  vendorCode: 'VEN-0002',
  legalName: 'Aqua Pumps and Engineers',
  tradeName: null,
  primaryCategory: 'PLUMBING',
  gstin: null,
  bankStatus: 'PENDING_VERIFICATION',
  bankMasked: null,
  kycHasExpired: true,
  kycNextExpiryOn: null,
  ratingAvg: null,
  ratingCount: 0,
  status: 'SUSPENDED',
  portalStatus: 'NONE',
});
function show(extra: Routes = {}, perms = VENDORS_ADMIN, features = VENDORS_PREMIUM) {
  signInAs(perms, features);
  const api = mockApi({ 'GET /vendors': ok([vendorRaw(), aqua], 'OK', pageOf(2)), ...extra });
  render(
    <ToastProvider>
      <VendorsTab />
    </ToastProvider>,
  );
  return api;
}
const lastListUrl = (api: ReturnType<typeof mockApi>) =>
  new URL(
    String(
      api.fn.mock.calls
        .map(c => String(c[0]))
        .filter(u => /\/vendors(\?|$)/.test(u))
        .at(-1),
    ),
  );

describe('Vendors list (S1)', () => {
  it('lists code, name, category, GSTIN, bank chip, rating and status', async () => {
    show();
    const table = await screen.findByRole('table', { name: 'Vendors' });
    const rows = within(table).getAllByRole('row');
    expect(
      within(rows[0]!)
        .getAllByRole('columnheader')
        .map(h => h.textContent),
    ).toEqual(['Code', 'Name', 'Category', 'GSTIN', 'Bank', 'Rating', 'Status', '']);
    expect(rows[1]).toHaveTextContent('VEN-0001');
    expect(rows[1]).toHaveTextContent('Shree Ganesh Lift Services Pvt Ltd');
    expect(rows[1]).toHaveTextContent('SG Lifts');
    expect(rows[1]).toHaveTextContent('Lift');
    expect(rows[1]).toHaveTextContent('27AABCS1234F1ZR');
    expect(rows[1]).toHaveTextContent('Verified');
    expect(rows[1]).toHaveTextContent('4.5 (6)');
    expect(rows[1]).toHaveTextContent('Active');
    expect(rows[1]).toHaveTextContent('KYC valid till 31 Mar 2027');
    expect(rows[2]).toHaveTextContent('Not registered');
    expect(rows[2]).toHaveTextContent('Pending');
    expect(rows[2]).toHaveTextContent('No ratings');
    expect(rows[2]).toHaveTextContent('Suspended');
    expect(rows[2]).toHaveTextContent('KYC expired');
    expect(
      within(rows[1]!).getByRole('link', { name: 'Shree Ganesh Lift Services Pvt Ltd' }),
    ).toHaveAttribute('href', '/admin/vendors/31');
    await userEvent.click(within(rows[2]!).getByRole('button', { name: 'Open Aqua Pumps and Engineers' }));
    expect(router.push).toHaveBeenCalledWith('/admin/vendors/32');
  });

  it('sends search, category, status and KYC-expiring filters', async () => {
    const api = show();
    await screen.findByRole('table', { name: 'Vendors' });
    expect(lastListUrl(api).searchParams.get('status')).toBeNull();
    await userEvent.type(screen.getByLabelText(/^Search/), 'lift');
    await waitFor(() => expect(lastListUrl(api).searchParams.get('q')).toBe('lift'));
    await userEvent.selectOptions(screen.getByLabelText(/^Category/), 'LIFT');
    await waitFor(() => expect(lastListUrl(api).searchParams.get('category')).toBe('LIFT'));
    await userEvent.click(screen.getByRole('button', { name: 'Blacklisted' }));
    await waitFor(() => expect(lastListUrl(api).searchParams.get('status')).toBe('BLACKLISTED'));
    await userEvent.click(screen.getByRole('button', { name: 'KYC expiring' }));
    await waitFor(() => expect(lastListUrl(api).searchParams.get('kycExpiring')).toBe('true'));
    expect(screen.getByRole('button', { name: 'KYC expiring' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('builds the 8.1.1 query', () => {
    expect(
      vendorListQuery({ segment: 'current', q: ' ', category: '', kycExpiring: false, page: 1 }),
    ).toEqual({
      page: 1,
      limit: 20,
    });
    expect(
      vendorListQuery({ segment: 'INACTIVE', q: ' sg ', category: 'LIFT', kycExpiring: true, page: 2 }),
    ).toEqual({ status: ['INACTIVE'], q: 'sg', category: 'LIFT', kycExpiring: true, page: 2, limit: 20 });
  });

  it('shows the empty state with Add vendor, and the filtered empty state', async () => {
    show({ 'GET /vendors': ok([], 'OK', pageOf(0)) });
    expect(
      await screen.findByText('No vendors yet. Add your lift, plumbing and security vendors.'),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Add vendor' }).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: 'Suspended' }));
    expect(await screen.findByText('No vendors match')).toBeInTheDocument();
  });

  it('shows the plan prompt on a 402 and hides Add vendor and rating for a viewer', async () => {
    show({ 'GET /vendors': err(402, 'FEATURE_NOT_IN_PLAN') });
    expect(await screen.findByText('Not available in your plan')).toBeInTheDocument();
    resetAll();
    document.body.innerHTML = '';
    show(
      {},
      ['vendors.vendors.view'],
      VENDORS_PREMIUM.filter(k => k !== 'procurement.vendor_rating_and_scorecard'),
    );
    const table = await screen.findByRole('table', { name: 'Vendors' });
    expect(screen.queryByRole('button', { name: 'Add vendor' })).not.toBeInTheDocument();
    expect(within(table).queryByRole('columnheader', { name: 'Rating' })).not.toBeInTheDocument();
  });
});

describe('Vendor form (S2, 8.1.2)', () => {
  const openForm = async (extra: Routes = {}) => {
    const api = show(extra);
    await screen.findByRole('table', { name: 'Vendors' });
    await userEvent.click(screen.getByRole('button', { name: 'Add vendor' }));
    return { api, dlg: await screen.findByRole('dialog', { name: 'Add vendor' }) };
  };
  const fill = async (dlg: HTMLElement, gstin: string) => {
    await userEvent.type(within(dlg).getByLabelText(/^Legal name/), 'Shree Ganesh Lift Services Pvt Ltd');
    await userEvent.selectOptions(within(dlg).getByLabelText(/^Entity type/), 'PRIVATE_LIMITED');
    await userEvent.selectOptions(within(dlg).getByLabelText(/^Main category/), 'LIFT');
    await userEvent.type(within(dlg).getByLabelText(/^GSTIN/), gstin);
    await userEvent.type(within(dlg).getByLabelText(/^Contact person/), 'Prakash Kulkarni');
    await userEvent.type(within(dlg).getByLabelText(/^Mobile/), '9820012345');
  };

  it('checks the GSTIN live, fills the PAN, posts with an idempotency key and opens the vendor', async () => {
    const { api, dlg } = await openForm({ 'POST /vendors': ok(vendorSavedRaw()) });
    await userEvent.type(within(dlg).getByLabelText(/^GSTIN/), '27AABCS1234F1ZX');
    expect(within(dlg).getByText(/The last character does not match/)).toBeInTheDocument();
    await userEvent.clear(within(dlg).getByLabelText(/^GSTIN/));
    await fill(dlg, '27aabcs1234f1zr');
    expect(within(dlg).getByText('Maharashtra (27) · PAN AABCS1234F')).toBeInTheDocument();
    expect(within(dlg).getByLabelText(/^PAN/)).toHaveValue('AABCS1234F');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add vendor' }));
    await waitFor(() => expect(api.last('POST', '/vendors')).toBeDefined());
    expect(api.last('POST', '/vendors')!.body).toEqual({
      legalName: 'Shree Ganesh Lift Services Pvt Ltd',
      tradeName: null,
      entityType: 'PRIVATE_LIMITED',
      primaryCategory: 'LIFT',
      otherCategories: [],
      gstRegistrationType: 'REGULAR',
      gstin: '27AABCS1234F1ZR',
      pan: 'AABCS1234F',
      msmeUdyamNo: null,
      contactName: 'Prakash Kulkarni',
      mobile: '9820012345',
      altMobile: null,
      email: null,
      addressLine1: null,
      addressLine2: null,
      city: null,
      pincode: null,
      defaultTdsSection: 'NONE',
      paymentTermsDays: 30,
      kycDocuments: [],
      notes: null,
    });
    const init = api.fn.mock.calls.find(c => /\/vendors$/.test(String(c[0])) && c[1]?.method === 'POST')![1]!;
    expect(new Headers(init.headers).get('Idempotency-Key')).toBeTruthy();
    expect(router.push).toHaveBeenCalledWith('/admin/vendors/31');
  });

  it('stops on client errors and shows API field errors', async () => {
    const { api, dlg } = await openForm({
      'POST /vendors': err(400, 'GSTIN_PAN_MISMATCH', [{ field: 'pan', message: 'PAN does not match' }]),
    });
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add vendor' }));
    expect(within(dlg).getByText('Enter the legal name (2 to 200 characters).')).toBeInTheDocument();
    expect(within(dlg).getByText('Enter the GSTIN of a registered vendor.')).toBeInTheDocument();
    expect(api.last('POST', '/vendors')).toBeUndefined();
    await fill(dlg, '27AABCS1234F1ZR');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add vendor' }));
    expect(await within(dlg).findByText('PAN does not match')).toBeInTheDocument();
    expect(within(dlg).getByText(/The PAN does not match characters 3 to 12/)).toBeInTheDocument();
  });

  it('offers to open the vendor that already has the GSTIN', async () => {
    const { dlg } = await openForm({
      'POST /vendors': err(409, 'VENDOR_GSTIN_EXISTS', [{ field: 'gstin', message: 'exists', vendorId: 31 }]),
    });
    await fill(dlg, '27AABCS1234F1ZR');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add vendor' }));
    expect(await within(dlg).findByText('Another vendor already has this GSTIN.')).toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Open that vendor' }));
    expect(router.push).toHaveBeenCalledWith('/admin/vendors/31');
  });

  it('uploads KYC documents with a valid-until date', async () => {
    fakeUploader();
    const { api, dlg } = await openForm({ 'POST /vendors': ok(vendorSavedRaw()) });
    await fill(dlg, '27AABCS1234F1ZR');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add document' }));
    await userEvent.selectOptions(within(dlg).getByLabelText(/^Document 1 type/), 'INSURANCE');
    await userEvent.type(within(dlg).getByLabelText(/^Valid until/), '2027-03-31');
    await userEvent.upload(
      within(dlg).getByLabelText('Document 1 file'),
      new File(['x'], 'insurance.pdf', { type: 'application/pdf' }),
    );
    expect(await within(dlg).findByText('Attached: insurance.pdf')).toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add vendor' }));
    await waitFor(() => expect(api.last('POST', '/vendors')).toBeDefined());
    expect((api.last('POST', '/vendors')!.body as { kycDocuments: unknown }).kycDocuments).toEqual([
      { docType: 'INSURANCE', fileId: 55, validUntil: '2027-03-31' },
    ]);
  });

  it('has no KYC section without the KYC plan key', async () => {
    signInAs(
      VENDORS_ADMIN,
      VENDORS_PREMIUM.filter(k => k !== 'procurement.kyc_documents_and_expiry'),
    );
    mockApi({ 'GET /vendors': ok([], 'OK', pageOf(0)) });
    render(
      <ToastProvider>
        <VendorsTab />
      </ToastProvider>,
    );
    await userEvent.click((await screen.findAllByRole('button', { name: 'Add vendor' }))[0]!);
    const dlg = await screen.findByRole('dialog', { name: 'Add vendor' });
    expect(within(dlg).queryByRole('button', { name: 'Add document' })).not.toBeInTheDocument();
  });
});

describe('vendorForm helpers', () => {
  const valid = (): VendorForm => ({
    ...emptyVendorForm(),
    legalName: 'SG Lifts',
    entityType: 'PRIVATE_LIMITED',
    primaryCategory: 'LIFT',
    gstin: '27AABCS1234F1ZR',
    contactName: 'Prakash',
    mobile: '9820012345',
  });

  it('checks GSTIN, PAN, registration and contact rules (BR-21-2 … 4)', () => {
    expect(vendorFormErrors(valid())).toEqual({});
    expect(vendorFormErrors({ ...valid(), gstin: '27AABCS1234F1ZX' }).gstin).toMatch(/not valid/);
    expect(vendorFormErrors({ ...valid(), pan: 'AABCS9999F' }).pan).toMatch(/does not match/);
    expect(vendorFormErrors({ ...valid(), pan: 'BAD' }).pan).toMatch(/not valid/);
    expect(vendorFormErrors({ ...valid(), gstRegistrationType: 'UNREGISTERED' })).toMatchObject({
      gstin: expect.stringMatching(/unregistered/),
      stateCode: 'Pick the state.',
    });
    expect(
      vendorFormErrors({ ...valid(), gstRegistrationType: 'UNREGISTERED', gstin: '', stateCode: '27' }),
    ).toEqual({});
    expect(vendorFormErrors({ ...valid(), altMobile: '9820012345' }).altMobile).toMatch(/different/);
    expect(vendorFormErrors({ ...valid(), msmeUdyamNo: 'UDYAM-1' }).msmeUdyamNo).toBeTruthy();
    expect(vendorFormErrors({ ...valid(), defaultTdsRatePct: '31' }).defaultTdsRatePct).toBeTruthy();
    expect(vendorFormErrors({ ...valid(), paymentTermsDays: '181' }).paymentTermsDays).toBeTruthy();
    expect(vendorFormErrors({ ...valid(), otherCategories: ['LIFT'] }).otherCategories).toMatch(
      /main category/,
    );
  });

  it('builds the body: unregistered sends the state, rate as a 4-decimal string', () => {
    const b = vendorBody(
      {
        ...valid(),
        gstRegistrationType: 'UNREGISTERED',
        gstin: '',
        stateCode: '24',
        defaultTdsSection: '194C',
        defaultTdsRatePct: '2',
      },
      false,
    );
    expect(b).toMatchObject({ gstin: null, pan: null, stateCode: '24', defaultTdsRatePct: '2.0000' });
    expect(b).not.toHaveProperty('kycDocuments');
    expect(vendorBody(valid(), true)).not.toHaveProperty('stateCode');
  });

  it('patches only changed fields with the version', () => {
    const d = mapVendorDetail(vendorDetailRaw());
    const initial = vendorFormOf(d);
    expect(vendorPatch(initial, initial, 5, true)).toEqual({ version: 5 });
    const withRate = { ...initial, defaultTdsRatePct: '1' };
    expect(vendorPatch(withRate, initial, 5, true)).toEqual({ defaultTdsRatePct: null, version: 5 });
    expect(vendorPatch(initial, withRate, 5, true)).toEqual({ defaultTdsRatePct: '1.0000', version: 5 });
    expect(vendorPatch(initial, { ...initial, city: 'Mumbai', paymentTermsDays: '45' }, 5, true)).toEqual({
      city: 'Mumbai',
      paymentTermsDays: 45,
      version: 5,
    });
    const kyc = vendorPatch(initial, { ...initial, kycDocuments: initial.kycDocuments.slice(1) }, 5, true);
    expect(kyc).toEqual({
      kycDocuments: [{ docType: 'INSURANCE', fileId: 9102, validUntil: '2027-03-31' }],
      version: 5,
    });
  });

  it('describes the GSTIN as it is typed', () => {
    expect(gstinHint('')).toBeNull();
    expect(gstinHint('27AAB')).toBeNull();
    expect(gstinHint('27AAPFU0939F1ZV')).toEqual({ ok: true, text: 'Maharashtra (27) · PAN AAPFU0939F' });
    expect(gstinHint('99AAPFU0939F1ZV')!.text).toMatch(/state code/);
  });
});
