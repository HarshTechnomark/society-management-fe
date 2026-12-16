/** Module 17 device routes for the console (spec 17 8.3; spec 27 BR-27-2, BR-27-34). */
import { gateApi } from '@/lib/gate/api';
import type { HeartbeatBody, HeartbeatResult, PairBody, PairResult } from '@/types/gate';

export const gateDevicesService = {
  /** `POST /gate/devices/pair`: no session; the response sets the HttpOnly device cookie. Needs the network. */
  pair: (body: PairBody) =>
    gateApi<PairResult>('/gate/devices/pair', { method: 'POST', body, recover: false }),
  /** `POST /gate/devices/heartbeat` every 60 s while visible; renews the cookie; `serverTime` feeds the clock. */
  heartbeat: (body: HeartbeatBody) =>
    gateApi<HeartbeatResult>('/gate/devices/heartbeat', {
      method: 'POST',
      body,
      activity: false,
      serverTimeOf: d => (d as HeartbeatResult | undefined)?.serverTime,
    }),
};
