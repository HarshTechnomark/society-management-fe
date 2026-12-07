import { describe, expect, it, vi } from 'vitest';

const redirect = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT ${url}`);
});
vi.mock('next/navigation', () => ({ redirect: (url: string) => redirect(url) }));

import BillsAlias from '@/app/(admin)/admin/vendors/bills/page';
import PoAlias from '@/app/(admin)/admin/purchase-orders/page';
import WorkOrdersAlias from '@/app/(admin)/admin/assets/work-orders/page';
import { tabHref } from './tabRedirect';

describe('tabHref', () => {
  it('keeps open and other params, and the alias sets the tab', () => {
    expect(tabHref('/admin/vendors', 'bills', { open: '12', tab: 'x', status: ['A', 'B'] })).toBe(
      '/admin/vendors?tab=bills&open=12&status=A&status=B',
    );
    expect(tabHref('/admin/assets', 'meters')).toBe('/admin/assets?tab=meters');
  });
});

describe('alias pages', () => {
  it('redirect to the tab with ?open= kept', async () => {
    await expect(BillsAlias({ searchParams: Promise.resolve({ open: '7' }) })).rejects.toThrow(
      'NEXT_REDIRECT /admin/vendors?tab=bills&open=7',
    );
    await expect(PoAlias({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      'NEXT_REDIRECT /admin/vendors?tab=purchase-orders',
    );
    await expect(
      WorkOrdersAlias({ searchParams: Promise.resolve({ open: '3', view: 'board' }) }),
    ).rejects.toThrow('NEXT_REDIRECT /admin/assets?tab=work-orders&open=3&view=board');
  });
});
