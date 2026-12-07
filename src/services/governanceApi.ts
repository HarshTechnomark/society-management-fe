/**
 * Module 22 request helpers shared by the `governance.*` service files (one file per screen part). Same helpers as
 * modules 20 and 21 (`pick` drops empty filters and joins arrays as comma lists, `post` with the Idem flag, `list`
 * reads `data[]` + `pagination`) plus `put`. Ballot routes never send an `Idempotency-Key` (BR-22-76).
 */
import { api } from '@/lib/apiClient';

export { del, items, list, patch, pick, post, type Query } from './staffApi';

export const put = <T>(path: string, body: unknown) => api<T>(path, { method: 'PUT', body });
