/** Module 21 part D call for the resident app: own flat consumption (8.9.6). */
import { api } from '@/lib/apiClient';
import type { ConsumptionQuery } from '@/types/vendors';
import { pick } from './vendorsApi';
import { mapConsumption } from './vendorsMappers';

export const meConsumptionService = {
  /** GET /me/utility-readings: APPROVED readings of the flat's meters grouped by month (WATER, 6 months default). */
  get: (q: ConsumptionQuery) => api<unknown>('/me/utility-readings', { query: pick(q) }).then(mapConsumption),
};
