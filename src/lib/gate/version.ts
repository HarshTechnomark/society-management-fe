/**
 * The guard console build version (`appVersion` of heartbeat and batch, `X-App-Version`; spec 27 8.2). Must match
 * `^\d+\.\d+\.\d+$`. Set `NEXT_PUBLIC_GATE_APP_VERSION` at build time; compared with `app.minAppVersion` (BR-27-66).
 */
export const GATE_APP_VERSION = /^\d+\.\d+\.\d+$/.test(process.env.NEXT_PUBLIC_GATE_APP_VERSION ?? '')
  ? process.env.NEXT_PUBLIC_GATE_APP_VERSION!
  : '1.0.0';

/** -1, 0 or 1 for two `x.y.z` versions. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}
