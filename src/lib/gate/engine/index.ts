/** The real console engine (module 27 part b, sub-module 27.3). */
export { createGateEngine, type EngineDeps, type RealGateEngine, type RealtimeName } from './engine';
export { browserEnv, testEnv, SYNC_TAG, SYNC_LOCK, type EngineEnv, type TestEnv } from './env';
export {
  gateNet,
  type EngineNet,
  type VehicleCacheItem,
  type VehicleCacheFeed,
  type UploadTicket,
} from './net';
export { incidentOffer, maskMobile, CLIENT_CODE, codeMessageKey, CODE_KEYS } from './pure';
export type { EngineCacheReader, StaffCard } from './refCache';
