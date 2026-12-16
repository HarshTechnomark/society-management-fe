/** Module 27 sync routes (spec 27 8.3, 8.6). Used by the engine (part b) and the 27.7 Sync Status screen. */
import { gateApi, gateApiList } from '@/lib/gate/api';
import type { BatchEnvelope, BatchHistoryItem, BatchResult, BatchStatus } from '@/types/gate';

export const gateSyncService = {
  /** `POST /gate/sync/batch`: no Idempotency-Key, `clientBatchId` plays that role (BR-27-35). */
  batch: (envelope: BatchEnvelope) =>
    gateApi<BatchResult>('/gate/sync/batch', {
      method: 'POST',
      body: envelope,
      activity: false,
      serverTimeOf: d => (d as BatchResult | undefined)?.serverTime,
    }),
  /** `GET /gate/sync/batches`: this device's last 7 days, newest first. */
  batches: (q: { status?: BatchStatus; page?: number; limit?: number } = {}) =>
    gateApiList<BatchHistoryItem>('/gate/sync/batches', { query: q, activity: false }),
};
