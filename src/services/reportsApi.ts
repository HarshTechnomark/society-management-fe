/**
 * Module 24 request helpers shared by the `reports.*` service files (one file per area). Same helpers as modules 20-23:
 * `pick` drops empty filters and joins arrays as comma lists (`columns`), `post` with the Idem flag (export, saved
 * report create, schedule create and run-now), `list` reads `data[]` + `pagination`.
 */
export { del, items, list, patch, pick, post, type Query } from './staffApi';

/** Report keys contain dots (`finance.defaulters`); job ids are strings (`rx_01JB…`); both go into paths encoded. */
export const enc = (v: string | number) => encodeURIComponent(String(v));
