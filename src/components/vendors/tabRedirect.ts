import { redirect } from 'next/navigation';

export type AliasSearchParams = Record<string, string | string[] | undefined>;

/**
 * Address of a tab of a module screen, keeping the other query params of the alias address
 * (for example `?open=<id>` from a bell link). The alias always sets `tab`.
 */
export function tabHref(base: string, tab: string, searchParams: AliasSearchParams = {}): string {
  const qs = new URLSearchParams();
  qs.set('tab', tab);
  for (const [key, value] of Object.entries(searchParams)) {
    if (key === 'tab' || value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) qs.append(key, v);
  }
  return `${base}?${qs.toString()}`;
}

/** Page body of an alias address: redirect to the tab with the query params kept. */
export async function redirectToTab(
  base: string,
  tab: string,
  searchParams: Promise<AliasSearchParams>,
): Promise<never> {
  redirect(tabHref(base, tab, await searchParams));
}
