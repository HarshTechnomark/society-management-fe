/**
 * Module 23 request helpers shared by the `documents.*` service files (one file per area / screen part). Same helpers
 * as modules 20-22: `pick` drops empty filters and joins arrays as comma lists, `post` with the Idem flag (every
 * "Idem" row of spec 8.1), `list` reads `data[]` + `pagination`.
 */
export { del, items, list, patch, pick, post, type Query } from './staffApi';

/** Ids go into paths as numbers; codes (public verify) are URL-encoded. */
export const enc = (v: string | number) => encodeURIComponent(String(v));
