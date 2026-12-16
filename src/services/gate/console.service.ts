/** Bootstrap, gate summary (module 17 8.12) and the module 27 console config (spec 27 8.5). */
import { gateApi } from '@/lib/gate/api';
import type { BootstrapResult, ConsoleConfig, GateSummary } from '@/types/gate';

export const gateConsoleService = {
  /** `GET /gate/bootstrap[?since=]`: full or delta reference data (BR-27-15). */
  bootstrap: (since?: string) =>
    gateApi<BootstrapResult>('/gate/bootstrap', { query: { since }, activity: false }),
  /** `GET /gate/summary`: counters of the device's gate (default), another gate, or `all`. */
  summary: (gateNodeId?: number | 'all') =>
    gateApi<GateSummary>('/gate/summary', { query: { gateNodeId }, activity: false }),
  /** `GET /gate/console/config`: settings, features, limits, app versions; `serverTime` feeds the clock (BR-27-43). */
  config: () =>
    gateApi<ConsoleConfig>('/gate/console/config', {
      activity: false,
      serverTimeOf: d => (d as ConsoleConfig | undefined)?.serverTime,
    }),
};
