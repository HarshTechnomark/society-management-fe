/** Module 20 request helpers shared by the `staff.*` service files (one file per screen part, BE README). */
import { api, apiList, type Pagination } from '@/lib/apiClient';
import { arr, obj } from './visitorsMappers';

export type Query = Record<string, string | number | boolean | undefined>;
/** Drops empty filters and joins arrays as comma lists (the 8.x "comma list" filters). */
export const pick = (q: object): Query =>
  Object.fromEntries(
    Object.entries(q)
      .map(([k, v]) => [k, Array.isArray(v) ? (v.length ? v.join(',') : undefined) : v])
      .filter(([, v]) => v !== undefined && v !== null && v !== ''),
  ) as Query;
export const post = <T>(path: string, body: unknown = {}, idempotent = false) =>
  api<T>(path, { method: 'POST', body, ...(idempotent ? { idempotent: true } : {}) });
export const patch = <T>(path: string, body: unknown) => api<T>(path, { method: 'PATCH', body });
export const del = (path: string, body?: unknown) =>
  api<unknown>(path, { method: 'DELETE', ...(body ? { body } : {}) }).then(() => undefined);
export async function list<T>(path: string, q: object, map: (raw: unknown) => T) {
  const r = await apiList<unknown>(path, { query: pick(q) });
  return { items: r.data.map(map), pagination: r.pagination as Pagination | undefined };
}
/** `{ items: [...] }` or a bare array. */
export const items = (d: unknown): unknown[] => (Array.isArray(d) ? d : arr(obj(d).items));

export type Reason = { reason: string; version: number };
export type Ver = { version: number };
