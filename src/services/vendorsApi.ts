/**
 * Module 21 request helpers shared by the `vendors.*` service files (one file per screen part). Same helpers as
 * module 20 (`staffApi.ts`: `pick` drops empty filters and joins arrays as comma lists, `post` with the Idem flag,
 * `list` reads `data[]` + `pagination`) plus `put` for 8.1.6.
 */
import { api } from '@/lib/apiClient';

export { del, items, list, patch, pick, post, type Query } from './staffApi';

export const put = <T>(path: string, body: unknown) => api<T>(path, { method: 'PUT', body });
