/**
 * Module 26 request helpers shared by the `community/*.service.ts` files. Base path `/community` (spec 8). Every write
 * that spec 8.1 marks "Idempotency-Key" goes through `idem()`; one new key per call, kept across the silent refresh.
 * Lists (BE README D1) carry the spec 8.0 forms inside `data`: `Page<T>` or `CursorPage<T>`.
 */
import { api } from '@/lib/apiClient';
import type { CursorPage, Page } from '@/types/community';
import { pick } from '../staffApi';
import { mapCursor, mapPage } from './mappers';

export { pick };
export const C = '/community';
/** Ids go into paths as numbers. */
export const enc = (v: string | number) => encodeURIComponent(String(v));

export const get = <T>(path: string, q: object = {}) => api<T>(path, { query: pick(q) });
/** POST without an Idempotency-Key. */
export const post = <T>(path: string, body: unknown = {}) => api<T>(path, { method: 'POST', body });
/** POST / PUT with an Idempotency-Key (spec 8.1 "Idempotency-Key"). */
export const idem = <T>(path: string, body: unknown = {}, method: 'POST' | 'PUT' = 'POST') =>
  api<T>(path, { method, body, idempotent: true });
export const put = <T>(path: string, body?: unknown) =>
  api<T>(path, { method: 'PUT', ...(body === undefined ? {} : { body }) });
export const patch = <T>(path: string, body: unknown) => api<T>(path, { method: 'PATCH', body });
export const del = <T = unknown>(path: string, body?: unknown) =>
  api<T>(path, { method: 'DELETE', ...(body === undefined ? {} : { body }) });

export async function page<T>(path: string, q: object, map: (raw: unknown) => T): Promise<Page<T>> {
  return mapPage(await api<unknown>(path, { query: pick(q) }), map);
}
export async function cursor<T>(path: string, q: object, map: (raw: unknown) => T): Promise<CursorPage<T>> {
  return mapCursor(await api<unknown>(path, { query: pick(q) }), map);
}
/** Background polling (spec 9.4, no socket client yet): does not bump the idle timer. */
export async function cursorQuiet<T>(
  path: string,
  q: object,
  map: (raw: unknown) => T,
): Promise<CursorPage<T>> {
  return mapCursor(await api<unknown>(path, { query: pick(q), activity: false }), map);
}
